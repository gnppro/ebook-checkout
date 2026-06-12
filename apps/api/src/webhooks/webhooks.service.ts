import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bull';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Queue } from 'bull';
import Stripe from 'stripe';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { EmailService } from '../email/email.service';
import { STRIPE_CLIENT } from '../checkout/checkout.constants';
import {
  PDF_GENERATION_QUEUE,
  PDF_GENERATION_JOB,
  PDF_JOB_OPTIONS,
} from './webhooks.constants';

export interface WebhookAckResponse {
  received: boolean;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe,
    private readonly config: ConfigService,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectQueue(PDF_GENERATION_QUEUE) private readonly pdfQueue: Queue,
    private readonly emailService: EmailService,
  ) {}

  async handleStripeEvent(
    rawBody: Buffer,
    signature: string,
  ): Promise<WebhookAckResponse> {
    const event = this.verifySignature(rawBody, signature);
    this.logger.log(`Received Stripe event ${event.id} (${event.type})`);

    try {
      switch (event.type) {
        case 'payment_intent.succeeded':
          await this.handlePaymentSucceeded(event.data.object);
          break;
        case 'payment_intent.payment_failed':
          this.handlePaymentFailed(event.data.object);
          break;
        default:
          this.logger.debug(`Ignoring Stripe event type ${event.type}`);
      }
    } catch (error) {
      // Always ack with 200: Stripe retries on non-2xx, and retries
      // cannot fix processing failures on our side.
      this.logger.error(
        `Failed to process Stripe event ${event.id} (${event.type})`,
        error instanceof Error ? error.stack : String(error),
      );
    }

    return { received: true };
  }

  private verifySignature(rawBody: Buffer, signature: string): Stripe.Event {
    if (!signature) {
      throw new BadRequestException('Missing stripe-signature header');
    }

    const webhookSecret = this.config.getOrThrow<string>(
      'STRIPE_WEBHOOK_SECRET',
    );

    try {
      return this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        webhookSecret,
      );
    } catch (error) {
      this.logger.warn(
        `Stripe webhook signature verification failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException('Invalid Stripe webhook signature');
    }
  }

  private async handlePaymentSucceeded(
    paymentIntent: Stripe.PaymentIntent,
  ): Promise<void> {
    const order = await this.orderRepository.findOne({
      where: { stripePaymentIntentId: paymentIntent.id },
      relations: { ebook: true },
    });

    if (!order) {
      this.logger.warn(`No order found for payment intent ${paymentIntent.id}`);
      return;
    }

    // Idempotency: Stripe may deliver the same event more than once
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      this.logger.log(
        `Order ${order.id} already processed (status ${order.status}), skipping`,
      );
      return;
    }

    order.status = OrderStatus.PAYMENT_CONFIRMED;
    order.stripeChargeId =
      typeof paymentIntent.latest_charge === 'string'
        ? paymentIntent.latest_charge
        : (paymentIntent.latest_charge?.id ?? null);
    await this.orderRepository.save(order);
    this.logger.log(`Order ${order.id} confirmed, payment ${paymentIntent.id}`);

    try {
      await this.pdfQueue.add(
        PDF_GENERATION_JOB,
        { orderId: order.id },
        { ...PDF_JOB_OPTIONS },
      );
    } catch (error) {
      this.logger.error(
        `Failed to enqueue PDF generation for order ${order.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }

    try {
      const charge = await this.resolveCharge(paymentIntent);
      await this.emailService.sendReceipt(order, charge);
    } catch (error) {
      this.logger.error(
        `Failed to send receipt email for order ${order.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async resolveCharge(
    paymentIntent: Stripe.PaymentIntent,
  ): Promise<Stripe.Charge | null> {
    if (
      paymentIntent.latest_charge &&
      typeof paymentIntent.latest_charge !== 'string'
    ) {
      return paymentIntent.latest_charge;
    }
    if (typeof paymentIntent.latest_charge === 'string') {
      return this.stripe.charges.retrieve(paymentIntent.latest_charge);
    }
    return null;
  }

  private handlePaymentFailed(paymentIntent: Stripe.PaymentIntent): void {
    this.logger.warn(
      `Payment failed for payment intent ${paymentIntent.id}: ${
        paymentIntent.last_payment_error?.message ?? 'unknown error'
      }`,
    );
  }
}
