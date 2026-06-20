import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { EmailService } from '../email/email.service';
import { STRIPE_CLIENT } from '../checkout/checkout.constants';
import { WebhooksService } from './webhooks.service';
import { PDF_GENERATION_QUEUE } from './webhooks.constants';

describe('WebhooksService', () => {
  let service: WebhooksService;

  const rawBody = Buffer.from('{"id":"evt_test"}');
  const signature = 't=123,v1=abc';

  const paymentIntent = {
    id: 'pi_test_123',
    latest_charge: 'ch_test_456',
    last_payment_error: null,
  };

  const succeededEvent = {
    id: 'evt_succeeded',
    type: 'payment_intent.succeeded',
    data: { object: paymentIntent },
  };

  const failedEvent = {
    id: 'evt_failed',
    type: 'payment_intent.payment_failed',
    data: {
      object: {
        ...paymentIntent,
        last_payment_error: { message: 'card declined' },
      },
    },
  };

  const stripe = {
    webhooks: { constructEvent: jest.fn() },
    charges: { retrieve: jest.fn() },
  };

  const config = {
    getOrThrow: jest.fn().mockReturnValue('whsec_test'),
  };

  let order: Partial<Order>;

  const orderRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };

  const pdfQueue = { add: jest.fn() };

  const emailService = { sendReceipt: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    order = {
      id: 'order-uuid',
      stripePaymentIntentId: paymentIntent.id,
      stripeChargeId: null,
      status: OrderStatus.PENDING_PAYMENT,
      buyerEmail: 'buyer@example.com',
    };

    stripe.webhooks.constructEvent.mockReturnValue(succeededEvent);
    stripe.charges.retrieve.mockResolvedValue({ id: 'ch_test_456' });
    config.getOrThrow.mockReturnValue('whsec_test');
    orderRepository.findOne.mockResolvedValue(order);
    orderRepository.save.mockImplementation((o: Order) => Promise.resolve(o));
    pdfQueue.add.mockResolvedValue({ id: 'job-1' });
    emailService.sendReceipt.mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      providers: [
        WebhooksService,
        { provide: STRIPE_CLIENT, useValue: stripe },
        { provide: ConfigService, useValue: config },
        { provide: getRepositoryToken(Order), useValue: orderRepository },
        { provide: getQueueToken(PDF_GENERATION_QUEUE), useValue: pdfQueue },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    service = moduleRef.get(WebhooksService);
  });

  describe('signature verification', () => {
    it('verifies the signature against the raw body and webhook secret', async () => {
      await service.handleStripeEvent(rawBody, signature);

      expect(stripe.webhooks.constructEvent).toHaveBeenCalledWith(
        rawBody,
        signature,
        'whsec_test',
      );
    });

    it('throws BadRequestException for an invalid signature', async () => {
      stripe.webhooks.constructEvent.mockImplementation(() => {
        throw new Error('No signatures found matching the expected signature');
      });

      await expect(
        service.handleStripeEvent(rawBody, signature),
      ).rejects.toThrow(BadRequestException);
      expect(orderRepository.findOne).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the signature header is missing', async () => {
      await expect(service.handleStripeEvent(rawBody, '')).rejects.toThrow(
        BadRequestException,
      );
      expect(stripe.webhooks.constructEvent).not.toHaveBeenCalled();
    });

    it('throws when STRIPE_WEBHOOK_SECRET is not configured', async () => {
      config.getOrThrow.mockImplementation(() => {
        throw new Error('STRIPE_WEBHOOK_SECRET is not defined');
      });

      await expect(
        service.handleStripeEvent(rawBody, signature),
      ).rejects.toThrow('STRIPE_WEBHOOK_SECRET is not defined');
    });
  });

  describe('payment_intent.succeeded', () => {
    it('confirms the order and persists the charge id', async () => {
      const result = await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.findOne).toHaveBeenCalledWith({
        where: { stripePaymentIntentId: paymentIntent.id },
        relations: { ebook: true },
      });
      expect(orderRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: OrderStatus.PAYMENT_CONFIRMED,
          stripeChargeId: 'ch_test_456',
        }),
      );
      expect(result).toEqual({ received: true });
    });

    it('extracts the charge id from an expanded latest_charge object', async () => {
      stripe.webhooks.constructEvent.mockReturnValue({
        ...succeededEvent,
        data: {
          object: { ...paymentIntent, latest_charge: { id: 'ch_expanded' } },
        },
      });

      await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ stripeChargeId: 'ch_expanded' }),
      );
    });

    it('enqueues a PDF generation job with the order id', async () => {
      await service.handleStripeEvent(rawBody, signature);

      expect(pdfQueue.add).toHaveBeenCalledWith(
        'generate-pdf',
        { orderId: 'order-uuid' },
        { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
      );
    });

    it('triggers the receipt email with the retrieved charge', async () => {
      await service.handleStripeEvent(rawBody, signature);

      expect(stripe.charges.retrieve).toHaveBeenCalledWith('ch_test_456');
      expect(emailService.sendReceipt).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-uuid' }),
        expect.objectContaining({ id: 'ch_test_456' }),
      );
    });

    it('passes an expanded latest_charge object without re-fetching it', async () => {
      const expandedCharge = { id: 'ch_expanded' };
      stripe.webhooks.constructEvent.mockReturnValue({
        ...succeededEvent,
        data: {
          object: { ...paymentIntent, latest_charge: expandedCharge },
        },
      });

      await service.handleStripeEvent(rawBody, signature);

      expect(stripe.charges.retrieve).not.toHaveBeenCalled();
      expect(emailService.sendReceipt).toHaveBeenCalledWith(
        expect.anything(),
        expandedCharge,
      );
    });

    it('still sends the receipt when the charge cannot be retrieved', async () => {
      stripe.charges.retrieve.mockRejectedValue(new Error('stripe down'));

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(result).toEqual({ received: true });
    });

    it('is a no-op when the order is already confirmed (idempotency)', async () => {
      order.status = OrderStatus.PAYMENT_CONFIRMED;

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.save).not.toHaveBeenCalled();
      expect(pdfQueue.add).not.toHaveBeenCalled();
      expect(emailService.sendReceipt).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true });
    });

    it('still acks when no order matches the payment intent', async () => {
      orderRepository.findOne.mockResolvedValue(null);

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.save).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true });
    });

    it('still acks with 200 when the database update fails', async () => {
      orderRepository.save.mockRejectedValue(new Error('db down'));

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(result).toEqual({ received: true });
    });

    it('still acks with 200 when enqueuing the PDF job fails', async () => {
      pdfQueue.add.mockRejectedValue(new Error('redis down'));

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.save).toHaveBeenCalled();
      expect(emailService.sendReceipt).toHaveBeenCalled();
      expect(result).toEqual({ received: true });
    });

    it('still acks with 200 when the receipt email fails', async () => {
      emailService.sendReceipt.mockRejectedValue(new Error('smtp down'));

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(result).toEqual({ received: true });
    });
  });

  describe('payment_intent.payment_failed', () => {
    it('acks without touching the order or the queue', async () => {
      stripe.webhooks.constructEvent.mockReturnValue(failedEvent);

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.save).not.toHaveBeenCalled();
      expect(pdfQueue.add).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true });
    });
  });

  describe('other event types', () => {
    it('acks unhandled event types without side effects', async () => {
      stripe.webhooks.constructEvent.mockReturnValue({
        id: 'evt_other',
        type: 'charge.refunded',
        data: { object: {} },
      });

      const result = await service.handleStripeEvent(rawBody, signature);

      expect(orderRepository.findOne).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true });
    });
  });
});
