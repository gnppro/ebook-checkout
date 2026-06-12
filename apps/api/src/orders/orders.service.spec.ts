import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let service: OrdersService;

  const orderRepository = {
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    save: jest.fn(),
  };

  const futureDate = new Date(Date.now() + 60 * 60 * 1000);
  const pastDate = new Date(Date.now() - 60 * 60 * 1000);

  let order: Partial<Order>;

  beforeEach(async () => {
    jest.clearAllMocks();

    order = {
      id: 'order-uuid',
      orderToken: 'token123',
      buyerEmail: 'john.doe@example.com',
      status: OrderStatus.PDF_READY,
      amountTotal: 1999,
      currency: 'usd',
      pdfSignedUrl: 'https://storage.example.com/signed-url',
      pdfSignedUrlExpiresAt: futureDate,
      downloadCount: 0,
      maxDownloads: 10,
      ebook: {
        title: 'My Ebook',
        coverImageUrl: 'https://cdn.example.com/cover.png',
      } as Order['ebook'],
    };

    orderRepository.findOne.mockResolvedValue(order);
    orderRepository.findOneBy.mockResolvedValue(order);
    orderRepository.save.mockImplementation((o: Order) => Promise.resolve(o));

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: getRepositoryToken(Order), useValue: orderRepository },
      ],
    }).compile();

    service = moduleRef.get(OrdersService);
  });

  describe('getOrderByToken', () => {
    it('returns a DTO with masked email and signed URL when PDF_READY', async () => {
      const dto = await service.getOrderByToken('token123');

      expect(orderRepository.findOne).toHaveBeenCalledWith({
        where: { orderToken: 'token123' },
        relations: { ebook: true },
      });
      expect(dto).toEqual({
        status: OrderStatus.PDF_READY,
        ebookTitle: 'My Ebook',
        ebookCoverUrl: 'https://cdn.example.com/cover.png',
        amountTotal: 1999,
        currency: 'usd',
        buyerEmail: 'joh***@example.com',
        pdfSignedUrl: 'https://storage.example.com/signed-url',
        downloadCount: 0,
        maxDownloads: 10,
        pdfSignedUrlExpiresAt: futureDate,
      });
    });

    it('returns null pdfSignedUrl when order is not PDF_READY', async () => {
      order.status = OrderStatus.PENDING_PAYMENT;
      order.pdfSignedUrlExpiresAt = null;

      const dto = await service.getOrderByToken('token123');

      expect(dto.status).toBe(OrderStatus.PENDING_PAYMENT);
      expect(dto.pdfSignedUrl).toBeNull();
    });

    it('throws NotFoundException for an unknown token', async () => {
      orderRepository.findOne.mockResolvedValue(null);

      await expect(service.getOrderByToken('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFoundException for an expired order', async () => {
      order.pdfSignedUrlExpiresAt = pastDate;

      await expect(service.getOrderByToken('token123')).rejects.toThrow(
        new NotFoundException('Order not found or expired'),
      );
    });
  });

  describe('initiateDownload', () => {
    it('increments downloadCount and returns the signed URL', async () => {
      const url = await service.initiateDownload('token123');

      expect(url).toBe('https://storage.example.com/signed-url');
      expect(order.downloadCount).toBe(1);
      expect(orderRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ downloadCount: 1 }),
      );
    });

    it('throws NotFoundException for an unknown token', async () => {
      orderRepository.findOneBy.mockResolvedValue(null);

      await expect(service.initiateDownload('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ForbiddenException when order is not PDF_READY', async () => {
      order.status = OrderStatus.PDF_PROCESSING;

      await expect(service.initiateDownload('token123')).rejects.toThrow(
        new ForbiddenException('Download not available'),
      );
      expect(orderRepository.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when download limit is reached', async () => {
      order.downloadCount = 10;

      await expect(service.initiateDownload('token123')).rejects.toThrow(
        new ForbiddenException('Download limit reached'),
      );
      expect(orderRepository.save).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when the link is expired', async () => {
      order.pdfSignedUrlExpiresAt = pastDate;

      await expect(service.initiateDownload('token123')).rejects.toThrow(
        new ForbiddenException('Link expired'),
      );
      expect(orderRepository.save).not.toHaveBeenCalled();
    });
  });
});
