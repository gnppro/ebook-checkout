import * as crypto from 'crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Stripe from 'stripe';
import type { Redis } from 'ioredis';
import { Ebook } from '../common/entities/ebook.entity';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { buildZodSchema } from '../common/utils/zod-schema-builder';
import { CreateCheckoutSessionDto } from './dto/create-checkout-session.dto';
import {
  CHECKOUT_SESSION_KEY_PREFIX,
  CHECKOUT_SESSION_TTL_SECONDS,
  REDIS_CLIENT,
  STRIPE_CLIENT,
} from './checkout.constants';

export interface CheckoutSessionResponse {
  sessionId: string;
  clientSecret: string;
  orderToken: string;
  amountTotal: number;
  currency: string;
}

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(Ebook)
    private readonly ebookRepository: Repository<Ebook>,
  ) {}

  async createSession(
    dto: CreateCheckoutSessionDto,
  ): Promise<CheckoutSessionResponse> {
    const ebook = await this.ebookRepository.findOneBy({
      id: dto.ebookId,
      isActive: true,
    });
    if (!ebook) {
      throw new NotFoundException(`Ebook ${dto.ebookId} not found`);
    }

    const validation = buildZodSchema(ebook.variables).safeParse(
      dto.storyVariables,
    );
    if (!validation.success) {
      throw new BadRequestException({
        message: 'Invalid story variables',
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const orderToken = crypto.randomBytes(16).toString('hex');

    const paymentIntent = await this.stripe.paymentIntents.create(
      {
        amount: ebook.priceInCents,
        currency: ebook.currency,
        receipt_email: dto.buyerEmail,
        metadata: { ebookId: ebook.id },
      },
      // Idempotency key prevents duplicate PaymentIntents if the request
      // is retried (e.g. network timeout between Stripe and us).
      { idempotencyKey: orderToken },
    );

    const order = this.orderRepository.create({
      orderToken,
      buyerEmail: dto.buyerEmail,
      ebookId: ebook.id,
      storyVariables: dto.storyVariables,
      stripePaymentIntentId: paymentIntent.id,
      amountTotal: ebook.priceInCents,
      currency: ebook.currency,
      status: OrderStatus.PENDING_PAYMENT,
    });
    await this.orderRepository.save(order);

    await this.redis.set(
      `${CHECKOUT_SESSION_KEY_PREFIX}${paymentIntent.id}`,
      JSON.stringify({
        orderId: order.id,
        orderToken,
        ebookId: ebook.id,
        buyerEmail: dto.buyerEmail,
        storyVariables: dto.storyVariables,
        amountTotal: ebook.priceInCents,
        currency: ebook.currency,
        status: OrderStatus.PENDING_PAYMENT,
      }),
      'EX',
      CHECKOUT_SESSION_TTL_SECONDS,
    );

    return {
      sessionId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret as string,
      orderToken,
      amountTotal: ebook.priceInCents,
      currency: ebook.currency,
    };
  }
}
