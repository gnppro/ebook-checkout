import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export interface EbookVariable {
  key: string; // matches {{key}} placeholder in PDF
  label: string;
  placeholder: string;
  type: 'text' | 'name' | 'city' | 'date';
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string; // regex string
}

@Entity('ebook')
export class Ebook {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  slug: string;

  @Column()
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column()
  coverImageUrl: string;

  @Column()
  pdfTemplatePath: string;

  @Column({ type: 'int' })
  priceInCents: number;

  @Column({ type: 'varchar', length: 3, default: 'usd' })
  currency: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  variables: EbookVariable[];

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
