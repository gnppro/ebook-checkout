import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order, OrderStatus } from '../common/entities/order.entity';
import { OrderDto } from './dto/order.dto';
import { maskEmail } from './utils/mask-email';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
  ) {}

  async getOrderByToken(orderToken: string): Promise<OrderDto> {
    const order = await this.orderRepository.findOne({
      where: { orderToken },
      relations: { ebook: true },
    });
    if (!order || this.isExpired(order)) {
      throw new NotFoundException('Order not found or expired');
    }

    return {
      status: order.status,
      ebookTitle: order.ebook.title,
      ebookCoverUrl: order.ebook.coverImageUrl,
      amountTotal: order.amountTotal,
      currency: order.currency,
      buyerEmail: maskEmail(order.buyerEmail),
      pdfSignedUrl:
        order.status === OrderStatus.PDF_READY ? order.pdfSignedUrl : null,
      downloadCount: order.downloadCount,
      maxDownloads: order.maxDownloads,
      pdfSignedUrlExpiresAt: order.pdfSignedUrlExpiresAt,
    };
  }

  async initiateDownload(orderToken: string): Promise<string> {
    const order = await this.orderRepository.findOneBy({ orderToken });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.status !== OrderStatus.PDF_READY || !order.pdfSignedUrl) {
      throw new ForbiddenException('Download not available');
    }
    if (order.downloadCount >= order.maxDownloads) {
      throw new ForbiddenException('Download limit reached');
    }
    if (this.isExpired(order)) {
      throw new ForbiddenException('Link expired');
    }

    order.downloadCount += 1;
    await this.orderRepository.save(order);

    return order.pdfSignedUrl;
  }

  private isExpired(order: Order): boolean {
    return (
      order.pdfSignedUrlExpiresAt !== null &&
      order.pdfSignedUrlExpiresAt.getTime() <= Date.now()
    );
  }
}
