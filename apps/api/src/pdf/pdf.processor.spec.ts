import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Job } from 'bull';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { Ebook } from '../common/entities/ebook.entity';
import { StorageService } from '../storage/storage.service';
import { EmailService } from '../email/email.service';
import { PdfProcessor } from './pdf.processor';
import { PdfService } from './pdf.service';
import { PdfVariablesService } from './pdf-variables.service';
import { GeneratePdfJobData } from './pdf.constants';

describe('PdfProcessor', () => {
  let processor: PdfProcessor;
  let order: Order;

  const orderRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const storageService = {
    download: jest.fn(),
    upload: jest.fn(),
    getSignedUrl: jest.fn(),
  };
  const pdfService = { injectVariables: jest.fn() };
  const pdfVariablesService = { buildVariablesMap: jest.fn() };
  const emailService = { sendDownloadReady: jest.fn() };
  const configService = {
    get: jest.fn((key: string, defaultValue?: unknown) =>
      key === 'PDF_DOWNLOAD_VALIDITY_DAYS' ? 7 : defaultValue,
    ),
  };

  const templateBuffer = Buffer.from('template-pdf');
  const personalizedBuffer = Buffer.from('personalized-pdf');
  const variables = { protagonistName: 'Alice' };

  function lastSavedOrder(): Order {
    const calls = orderRepository.save.mock.calls as [Order][];
    return calls[calls.length - 1][0];
  }

  function makeJob(
    overrides: Partial<Job<GeneratePdfJobData>> = {},
  ): Job<GeneratePdfJobData> {
    return {
      data: { orderId: 'order-uuid' },
      attemptsMade: 0,
      opts: { attempts: 3 },
      ...overrides,
    } as Job<GeneratePdfJobData>;
  }

  beforeEach(async () => {
    jest.clearAllMocks();

    order = {
      id: 'order-uuid',
      orderToken: 'tok123abc',
      buyerEmail: 'buyer@example.com',
      status: OrderStatus.PAYMENT_CONFIRMED,
      storyVariables: { protagonistName: 'Alice' },
      createdAt: new Date('2026-06-01T12:00:00Z'),
      ebook: {
        pdfTemplatePath: 'ebooks/template.pdf',
        variables: [],
      } as unknown as Ebook,
    } as unknown as Order;

    orderRepository.findOne.mockResolvedValue(order);
    orderRepository.save.mockImplementation((o: Order) => Promise.resolve(o));
    storageService.download.mockResolvedValue(templateBuffer);
    storageService.upload.mockResolvedValue(undefined);
    storageService.getSignedUrl.mockResolvedValue('https://signed.example/pdf');
    pdfVariablesService.buildVariablesMap.mockReturnValue(variables);
    pdfService.injectVariables.mockResolvedValue(personalizedBuffer);
    emailService.sendDownloadReady.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PdfProcessor,
        { provide: getRepositoryToken(Order), useValue: orderRepository },
        { provide: ConfigService, useValue: configService },
        { provide: StorageService, useValue: storageService },
        { provide: PdfService, useValue: pdfService },
        { provide: PdfVariablesService, useValue: pdfVariablesService },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    processor = module.get(PdfProcessor);
  });

  it('runs the full pipeline and marks the order PDF_READY', async () => {
    // save() receives the same mutated object, so capture status per call
    const savedStatuses: OrderStatus[] = [];
    orderRepository.save.mockImplementation((o: Order) => {
      savedStatuses.push(o.status);
      return Promise.resolve(o);
    });

    await processor.handleGeneratePdf(makeJob());

    expect(savedStatuses).toEqual([
      OrderStatus.PDF_PROCESSING,
      OrderStatus.PDF_READY,
    ]);

    expect(storageService.download).toHaveBeenCalledWith('ebooks/template.pdf');
    expect(pdfVariablesService.buildVariablesMap).toHaveBeenCalledWith(
      order,
      order.ebook,
    );
    expect(pdfService.injectVariables).toHaveBeenCalledWith(
      templateBuffer,
      variables,
    );
    expect(storageService.upload).toHaveBeenCalledWith(
      'pdfs/order-uuid/tok123abc.pdf',
      personalizedBuffer,
      'application/pdf',
    );
    expect(storageService.getSignedUrl).toHaveBeenCalledWith(
      'pdfs/order-uuid/tok123abc.pdf',
      7 * 86_400,
    );

    const finalSave = lastSavedOrder();
    expect(finalSave.status).toBe(OrderStatus.PDF_READY);
    expect(finalSave.pdfKey).toBe('pdfs/order-uuid/tok123abc.pdf');
    expect(finalSave.pdfSignedUrl).toBe('https://signed.example/pdf');
    expect(finalSave.pdfSignedUrlExpiresAt).toBeInstanceOf(Date);
    expect(finalSave.pdfSignedUrlExpiresAt!.getTime()).toBeGreaterThan(
      Date.now(),
    );

    expect(emailService.sendDownloadReady).toHaveBeenCalledWith(
      order,
      order.ebook,
    );
  });

  it('drops the job silently when the order does not exist', async () => {
    orderRepository.findOne.mockResolvedValue(null);

    await processor.handleGeneratePdf(makeJob());

    expect(orderRepository.save).not.toHaveBeenCalled();
    expect(storageService.download).not.toHaveBeenCalled();
  });

  it('rethrows on failure without marking PDF_FAILED when retries remain', async () => {
    const error = new Error('download failed');
    storageService.download.mockRejectedValue(error);

    await expect(
      processor.handleGeneratePdf(makeJob({ attemptsMade: 0 })),
    ).rejects.toBe(error);

    const savedStatuses = orderRepository.save.mock.calls.map(
      ([o]: [Order]) => o.status,
    );
    expect(savedStatuses).not.toContain(OrderStatus.PDF_FAILED);
  });

  it('marks the order PDF_FAILED on the final attempt', async () => {
    const error = new Error('download failed');
    storageService.download.mockRejectedValue(error);

    // Bull increments attemptsMade after each failure: 3rd run has attemptsMade=2
    await expect(
      processor.handleGeneratePdf(makeJob({ attemptsMade: 2 })),
    ).rejects.toBe(error);

    expect(lastSavedOrder().status).toBe(OrderStatus.PDF_FAILED);
  });

  it('still marks PDF_READY if the download-ready email fails', async () => {
    emailService.sendDownloadReady.mockRejectedValue(new Error('smtp down'));

    await processor.handleGeneratePdf(makeJob());

    expect(lastSavedOrder().status).toBe(OrderStatus.PDF_READY);
  });
});
