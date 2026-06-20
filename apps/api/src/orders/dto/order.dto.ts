import { OrderStatus } from '../../common/entities/order.entity';

export class OrderDto {
  status: OrderStatus;
  ebookTitle: string;
  ebookCoverUrl: string;
  amountTotal: number;
  currency: string;
  buyerEmail: string;
  pdfSignedUrl: string | null;
  downloadCount: number;
  maxDownloads: number;
  pdfSignedUrlExpiresAt: Date | null;
}
