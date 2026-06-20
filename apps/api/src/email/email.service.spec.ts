import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type Stripe from 'stripe';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { Ebook } from '../common/entities/ebook.entity';
import { EmailService } from './email.service';

interface SendPayload {
  from: string;
  to: string;
  subject: string;
  html: string;
}

interface SendResult {
  data: { id: string } | null;
  error: { name: string; message: string } | null;
}

const sendMock = jest.fn<Promise<SendResult>, [SendPayload]>();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: sendMock },
  })),
}));

describe('EmailService', () => {
  let service: EmailService;

  const config = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, string> = {
        RESEND_API_KEY: 're_test_key',
        EMAIL_FROM: 'orders@example.com',
        APP_BASE_URL: 'https://shop.example.com',
      };
      return values[key];
    }),
    get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
  };

  const orderRepository = { save: jest.fn<Promise<Order>, [Order]>() };

  const ebook = { title: 'My Custom Story' } as Ebook;

  let order: Order;

  const charge = {
    payment_method_details: { card: { last4: '4242' } },
  } as Stripe.Charge;

  beforeEach(async () => {
    jest.clearAllMocks();

    order = {
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeee12345678',
      orderToken: 'tok123abc',
      buyerEmail: 'buyer@example.com',
      storyVariables: { heroName: 'Luna' },
      amountTotal: 1999,
      currency: 'usd',
      status: OrderStatus.PAYMENT_CONFIRMED,
      maxDownloads: 10,
      receiptEmailSentAt: null,
      downloadEmailSentAt: null,
      createdAt: new Date('2026-06-12T00:00:00Z'),
      ebook,
    } as unknown as Order;

    sendMock.mockResolvedValue({ data: { id: 'email-1' }, error: null });
    orderRepository.save.mockImplementation((o: Order) => Promise.resolve(o));

    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailService,
        { provide: ConfigService, useValue: config },
        { provide: getRepositoryToken(Order), useValue: orderRepository },
      ],
    }).compile();

    service = moduleRef.get(EmailService);
  });

  describe('sendReceipt', () => {
    it('sends the receipt with the expected envelope and content', async () => {
      await service.sendReceipt(order, charge);

      expect(sendMock).toHaveBeenCalledTimes(1);
      const payload = sendMock.mock.calls[0][0];
      expect(payload.from).toBe('orders@example.com');
      expect(payload.to).toBe('buyer@example.com');
      expect(payload.subject).toBe('Your Order Receipt - My Custom Story');
      expect(payload.html).toContain('eeee12345678'.slice(-8));
      expect(payload.html).toContain('$19.99');
      expect(payload.html).toContain('4242');
      expect(payload.html).toContain(
        'https://shop.example.com/order/tok123abc',
      );
      expect(payload.html).toContain('buyer@example.com');
    });

    it('updates receiptEmailSentAt after a successful send', async () => {
      await service.sendReceipt(order, charge);

      expect(orderRepository.save).toHaveBeenCalledTimes(1);
      const saved = orderRepository.save.mock.calls[0][0];
      expect(saved.receiptEmailSentAt).toBeInstanceOf(Date);
    });

    it('omits card details when no charge is available', async () => {
      await service.sendReceipt(order, null);

      const payload = sendMock.mock.calls[0][0];
      expect(payload.html).not.toContain('Card ending in');
    });

    it('skips sending when the receipt was already sent (idempotency)', async () => {
      order.receiptEmailSentAt = new Date();

      await service.sendReceipt(order, charge);

      expect(sendMock).not.toHaveBeenCalled();
      expect(orderRepository.save).not.toHaveBeenCalled();
    });

    it('does not throw and does not update the timestamp when sending fails', async () => {
      sendMock.mockRejectedValue(new Error('network down'));

      await expect(service.sendReceipt(order, charge)).resolves.toBeUndefined();
      expect(orderRepository.save).not.toHaveBeenCalled();
    });

    it('treats a Resend API error response as a failure', async () => {
      sendMock.mockResolvedValue({
        data: null,
        error: { name: 'validation_error', message: 'invalid from address' },
      });

      await expect(service.sendReceipt(order, charge)).resolves.toBeUndefined();
      expect(orderRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('sendDownloadReady', () => {
    it('sends the download email with CTA link and expiry notice', async () => {
      await service.sendDownloadReady(order, ebook);

      expect(sendMock).toHaveBeenCalledTimes(1);
      const payload = sendMock.mock.calls[0][0];
      expect(payload.from).toBe('orders@example.com');
      expect(payload.to).toBe('buyer@example.com');
      expect(payload.html).toContain(
        'https://shop.example.com/download/tok123abc',
      );
      expect(payload.html).toContain('Download My eBook');
      expect(payload.html).toContain('7 days');
      expect(payload.html).toContain('10 downloads');
      expect(payload.html).toContain(
        'https://shop.example.com/order/tok123abc',
      );
    });

    it('greets the buyer using the first story variable', async () => {
      await service.sendDownloadReady(order, ebook);

      const payload = sendMock.mock.calls[0][0];
      expect(payload.html).toContain('Hi Luna,');
    });

    it("falls back to 'Hi there' when no story variables exist", async () => {
      order.storyVariables = {};

      await service.sendDownloadReady(order, ebook);

      const payload = sendMock.mock.calls[0][0];
      expect(payload.html).toContain('Hi there,');
    });

    it('updates downloadEmailSentAt after a successful send', async () => {
      await service.sendDownloadReady(order, ebook);

      expect(orderRepository.save).toHaveBeenCalledTimes(1);
      const saved = orderRepository.save.mock.calls[0][0];
      expect(saved.downloadEmailSentAt).toBeInstanceOf(Date);
    });

    it('skips sending when the download email was already sent (idempotency)', async () => {
      order.downloadEmailSentAt = new Date();

      await service.sendDownloadReady(order, ebook);

      expect(sendMock).not.toHaveBeenCalled();
      expect(orderRepository.save).not.toHaveBeenCalled();
    });

    it('does not throw when sending fails', async () => {
      sendMock.mockRejectedValue(new Error('network down'));

      await expect(
        service.sendDownloadReady(order, ebook),
      ).resolves.toBeUndefined();
      expect(orderRepository.save).not.toHaveBeenCalled();
    });
  });
});
