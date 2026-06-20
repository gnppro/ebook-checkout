import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Handlebars from 'handlebars';
import { Resend } from 'resend';
import type Stripe from 'stripe';
import { Order } from '../common/entities/order.entity';
import { Ebook } from '../common/entities/ebook.entity';

const TEMPLATES_DIR = join(__dirname, 'templates');

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend: Resend;
  private readonly emailFrom: string;
  private readonly appBaseUrl: string;
  private readonly templateCache = new Map<
    string,
    Handlebars.TemplateDelegate
  >();

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
  ) {
    this.resend = new Resend(this.config.getOrThrow<string>('RESEND_API_KEY'));
    this.emailFrom = this.config.getOrThrow<string>('EMAIL_FROM');
    this.appBaseUrl = this.config
      .getOrThrow<string>('APP_BASE_URL')
      .replace(/\/+$/, '');
  }

  /**
   * Sends the purchase receipt email. Failures are logged but never thrown
   * so email delivery cannot block the payment confirmation flow.
   */
  async sendReceipt(
    order: Order,
    charge?: Stripe.Charge | null,
  ): Promise<void> {
    if (order.receiptEmailSentAt) {
      this.logger.log(
        `Receipt email already sent for order ${order.id}, skipping`,
      );
      return;
    }

    try {
      const ebookTitle = order.ebook?.title ?? 'Your eBook';
      const html = await this.render('receipt.hbs', {
        orderIdShort: order.id.slice(-8),
        ebookTitle,
        amountFormatted: this.formatAmount(order.amountTotal, order.currency),
        cardLast4: charge?.payment_method_details?.card?.last4 ?? null,
        purchaseDate: this.formatDate(order.createdAt),
        buyerEmail: order.buyerEmail,
        trackingUrl: `${this.appBaseUrl}/order/${order.orderToken}`,
      });

      await this.send(
        order.buyerEmail,
        `Your Order Receipt - ${ebookTitle}`,
        html,
      );

      order.receiptEmailSentAt = new Date();
      await this.orderRepository.save(order);
      this.logger.log(`Receipt email sent for order ${order.id}`);
    } catch (error) {
      this.logger.error(
        `Failed to send receipt email for order ${order.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Sends the download-ready email once the personalized PDF is available.
   * Failures are logged but never thrown (non-blocking).
   */
  async sendDownloadReady(order: Order, ebook?: Ebook): Promise<void> {
    if (order.downloadEmailSentAt) {
      this.logger.log(
        `Download-ready email already sent for order ${order.id}, skipping`,
      );
      return;
    }

    try {
      const resolvedEbook = ebook ?? order.ebook;
      const ebookTitle = resolvedEbook?.title ?? 'Your eBook';
      const validityDays = this.config.get<number>(
        'PDF_DOWNLOAD_VALIDITY_DAYS',
        7,
      );

      const html = await this.render('download-ready.hbs', {
        greetingName: this.resolveGreetingName(order),
        ebookTitle,
        downloadUrl: `${this.appBaseUrl}/download/${order.orderToken}`,
        trackingUrl: `${this.appBaseUrl}/order/${order.orderToken}`,
        expiryDays: validityDays,
        maxDownloads: order.maxDownloads,
      });

      await this.send(order.buyerEmail, `${ebookTitle} is ready!`, html);

      order.downloadEmailSentAt = new Date();
      await this.orderRepository.save(order);
      this.logger.log(`Download-ready email sent for order ${order.id}`);
    } catch (error) {
      this.logger.error(
        `Failed to send download-ready email for order ${order.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async send(to: string, subject: string, html: string) {
    const { error } = await this.resend.emails.send({
      from: this.emailFrom,
      to,
      subject,
      html,
    });
    if (error) {
      throw new Error(`Resend API error: ${error.name}: ${error.message}`);
    }
  }

  private async render(
    templateName: string,
    context: Record<string, unknown>,
  ): Promise<string> {
    let template = this.templateCache.get(templateName);
    if (!template) {
      const source = await readFile(join(TEMPLATES_DIR, templateName), 'utf8');
      template = Handlebars.compile(source);
      this.templateCache.set(templateName, template);
    }
    return template(context);
  }

  private resolveGreetingName(order: Order): string | null {
    const firstValue = Object.values(order.storyVariables ?? {})[0];
    return firstValue?.trim() ? firstValue.trim() : null;
  }

  private formatAmount(amountInCents: number, currency: string): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amountInCents / 100);
  }

  private formatDate(date: Date): string {
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(date);
  }
}
