// Mirrors the API's Ebook entity (apps/api/src/common/entities/ebook.entity.ts)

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

export interface Ebook {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImageUrl: string;
  priceInCents: number;
  currency: string;
  variables: EbookVariable[];
  isActive: boolean;
}

export interface CheckoutSessionResponse {
  sessionId: string;
  clientSecret: string;
  orderToken: string;
  amountTotal: number;
  currency: string;
}

export type StoryVariables = Record<string, string>;
