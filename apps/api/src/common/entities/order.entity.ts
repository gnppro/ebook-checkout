import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Ebook } from './ebook.entity';

export enum OrderStatus {
  PENDING_PAYMENT = 'pending_payment',
  PAYMENT_CONFIRMED = 'payment_confirmed',
  PDF_PROCESSING = 'pdf_processing',
  PDF_READY = 'pdf_ready',
  PDF_FAILED = 'pdf_failed',
}

@Entity('order')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  orderToken: string;

  @Column()
  buyerEmail: string;

  @Column({ type: 'uuid' })
  ebookId: string;

  @ManyToOne(() => Ebook)
  @JoinColumn({ name: 'ebookId' })
  ebook: Ebook;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  storyVariables: Record<string, string>;

  @Index({ unique: true })
  @Column()
  stripePaymentIntentId: string;

  @Column({ type: 'varchar', nullable: true })
  stripeChargeId: string | null;

  @Column({ type: 'int' })
  amountTotal: number;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    default: OrderStatus.PENDING_PAYMENT,
  })
  status: OrderStatus;

  @Column({ type: 'varchar', nullable: true })
  pdfKey: string | null;

  @Column({ type: 'text', nullable: true })
  pdfSignedUrl: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  pdfSignedUrlExpiresAt: Date | null;

  @Column({ type: 'int', default: 0 })
  downloadCount: number;

  @Column({ type: 'int', default: 10 })
  maxDownloads: number;

  @Column({ type: 'timestamptz', nullable: true })
  receiptEmailSentAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  downloadEmailSentAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
