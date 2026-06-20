import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Ebook } from '../common/entities/ebook.entity';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { CheckoutService } from './checkout.service';
import { REDIS_CLIENT, STRIPE_CLIENT } from './checkout.constants';

describe('CheckoutService', () => {
  let service: CheckoutService;

  const ebook: Partial<Ebook> = {
    id: 'a3bb189e-8bf9-3888-9912-ace4e6543002',
    title: 'My Adventure',
    priceInCents: 1999,
    currency: 'usd',
    isActive: true,
    variables: [
      {
        key: 'heroName',
        label: 'Hero Name',
        placeholder: 'e.g. Alice',
        type: 'name',
        required: true,
        minLength: 2,
        maxLength: 30,
      },
    ],
  };

  const stripe = {
    paymentIntents: {
      create: jest.fn().mockResolvedValue({
        id: 'pi_test_123',
        client_secret: 'pi_test_123_secret_abc',
      }),
    },
  };

  const redis = { set: jest.fn().mockResolvedValue('OK') };

  const orderRepository = {
    create: jest.fn((data: Partial<Order>) => ({
      ...data,
      id: 'order-uuid',
    })),
    save: jest.fn((order: Order) => Promise.resolve(order)),
  };

  const ebookRepository = { findOneBy: jest.fn().mockResolvedValue(ebook) };

  const dto = {
    ebookId: ebook.id as string,
    storyVariables: { heroName: 'Alice' },
    buyerEmail: 'buyer@example.com',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    ebookRepository.findOneBy.mockResolvedValue(ebook);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CheckoutService,
        { provide: STRIPE_CLIENT, useValue: stripe },
        { provide: REDIS_CLIENT, useValue: redis },
        { provide: getRepositoryToken(Order), useValue: orderRepository },
        { provide: getRepositoryToken(Ebook), useValue: ebookRepository },
      ],
    }).compile();

    service = moduleRef.get(CheckoutService);
  });

  it('creates a payment intent with the ebook price and metadata', async () => {
    await service.createSession(dto);

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      {
        amount: 1999,
        currency: 'usd',
        receipt_email: 'buyer@example.com',
        metadata: { ebookId: ebook.id },
      },
      { idempotencyKey: expect.any(String) as string },
    );
  });

  it('uses the orderToken as the Stripe idempotency key', async () => {
    const response = await service.createSession(dto);

    const calls = stripe.paymentIntents.create.mock.calls as unknown[][];
    expect(calls[0][1]).toEqual({
      idempotencyKey: response.orderToken,
    });
  });

  it('persists an Order with PENDING_PAYMENT status', async () => {
    await service.createSession(dto);

    expect(orderRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        buyerEmail: 'buyer@example.com',
        ebookId: ebook.id,
        stripePaymentIntentId: 'pi_test_123',
        amountTotal: 1999,
        currency: 'usd',
        status: OrderStatus.PENDING_PAYMENT,
        storyVariables: { heroName: 'Alice' },
      }),
    );
    expect(orderRepository.save).toHaveBeenCalled();
  });

  it('stores the checkout session in Redis with a 1h TTL', async () => {
    await service.createSession(dto);

    expect(redis.set).toHaveBeenCalledWith(
      'checkout:pi_test_123',
      expect.any(String),
      'EX',
      3600,
    );
    const [, payload] = redis.set.mock.calls[0] as [string, string];
    const stored = JSON.parse(payload) as Record<string, unknown>;
    expect(stored).toMatchObject({
      orderId: 'order-uuid',
      ebookId: ebook.id,
      buyerEmail: 'buyer@example.com',
      amountTotal: 1999,
      status: OrderStatus.PENDING_PAYMENT,
    });
  });

  it('returns the session response with a 32-char hex orderToken', async () => {
    const result = await service.createSession(dto);

    expect(result).toMatchObject({
      sessionId: 'pi_test_123',
      clientSecret: 'pi_test_123_secret_abc',
      amountTotal: 1999,
      currency: 'usd',
    });
    expect(result.orderToken).toMatch(/^[0-9a-f]{32}$/);
  });

  it('throws NotFoundException when the ebook does not exist', async () => {
    ebookRepository.findOneBy.mockResolvedValue(null);

    await expect(service.createSession(dto)).rejects.toThrow(NotFoundException);
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('throws BadRequestException with field errors for invalid storyVariables', async () => {
    const invalid = { ...dto, storyVariables: { heroName: 'A' } };

    const error = (await service
      .createSession(invalid)
      .catch((e: unknown) => e)) as BadRequestException;
    expect(error).toBeInstanceOf(BadRequestException);
    const response = error.getResponse() as { errors: unknown };
    expect(response.errors).toEqual([
      expect.objectContaining({ field: 'heroName' }),
    ]);
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('throws BadRequestException for unknown storyVariables keys', async () => {
    const invalid = {
      ...dto,
      storyVariables: { heroName: 'Alice', hacker: 'x' },
    };

    await expect(service.createSession(invalid)).rejects.toThrow(
      BadRequestException,
    );
  });
});
