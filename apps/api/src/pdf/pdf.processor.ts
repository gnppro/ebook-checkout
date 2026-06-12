import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Process, Processor } from '@nestjs/bull';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Job } from 'bull';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { StorageService } from '../storage/storage.service';
import { EmailService } from '../email/email.service';
import { PdfService } from './pdf.service';
import { PdfVariablesService } from './pdf-variables.service';
import {
  GeneratePdfJobData,
  PDF_GENERATION_JOB,
  PDF_GENERATION_QUEUE,
} from './pdf.constants';

const SECONDS_PER_DAY = 86_400;

@Processor(PDF_GENERATION_QUEUE)
export class PdfProcessor {
  private readonly logger = new Logger(PdfProcessor.name);

  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    private readonly config: ConfigService,
    private readonly storageService: StorageService,
    private readonly pdfService: PdfService,
    private readonly pdfVariablesService: PdfVariablesService,
    private readonly emailService: EmailService,
  ) {}

  @Process(PDF_GENERATION_JOB)
  async handleGeneratePdf(job: Job<GeneratePdfJobData>): Promise<void> {
    const { orderId } = job.data;

    const order = await this.orderRepository.findOne({
      where: { id: orderId },
      relations: { ebook: true },
    });
    if (!order) {
      this.logger.error(`Order ${orderId} not found, dropping PDF job`);
      return;
    }

    try {
      order.status = OrderStatus.PDF_PROCESSING;
      await this.orderRepository.save(order);

      const templateBuffer = await this.storageService.download(
        order.ebook.pdfTemplatePath,
      );

      const variables = this.pdfVariablesService.buildVariablesMap(
        order,
        order.ebook,
      );
      const personalizedPdf = await this.pdfService.injectVariables(
        templateBuffer,
        variables,
      );

      const pdfKey = `pdfs/${order.id}/${order.orderToken}.pdf`;
      await this.storageService.upload(
        pdfKey,
        personalizedPdf,
        'application/pdf',
      );

      const validityDays = this.config.get<number>(
        'PDF_DOWNLOAD_VALIDITY_DAYS',
        7,
      );
      const validitySeconds = validityDays * SECONDS_PER_DAY;
      const pdfSignedUrl = await this.storageService.getSignedUrl(
        pdfKey,
        validitySeconds,
      );

      order.pdfKey = pdfKey;
      order.pdfSignedUrl = pdfSignedUrl;
      order.pdfSignedUrlExpiresAt = new Date(
        Date.now() + validitySeconds * 1000,
      );
      order.status = OrderStatus.PDF_READY;
      await this.orderRepository.save(order);
      this.logger.log(`Personalized PDF ready for order ${order.id}`);

      try {
        await this.emailService.sendDownloadReady(order, order.ebook);
      } catch (error) {
        this.logger.error(
          `Failed to send download-ready email for order ${order.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    } catch (error) {
      await this.handleFailure(job, order, error);
      throw error;
    }
  }

  /**
   * Bull increments attemptsMade only after a failure is recorded, so on
   * the Nth processing attempt attemptsMade === N - 1.
   */
  private async handleFailure(
    job: Job<GeneratePdfJobData>,
    order: Order,
    error: unknown,
  ): Promise<void> {
    const attempts = job.opts.attempts ?? 1;
    const isFinalAttempt = job.attemptsMade + 1 >= attempts;

    this.logger.error(
      `PDF generation failed for order ${order.id} ` +
        `(attempt ${job.attemptsMade + 1}/${attempts})`,
      error instanceof Error ? error.stack : String(error),
    );

    if (isFinalAttempt) {
      // Future: report to Sentry / alerting channel
      this.logger.error(
        `PDF generation exhausted retries for order ${order.id}, marking PDF_FAILED`,
      );
      order.status = OrderStatus.PDF_FAILED;
      await this.orderRepository.save(order);
    }
  }
}
