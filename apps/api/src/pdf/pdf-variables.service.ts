import { Injectable } from '@nestjs/common';
import { Order } from '../common/entities/order.entity';
import { Ebook } from '../common/entities/ebook.entity';

@Injectable()
export class PdfVariablesService {
  /**
   * Merges buyer-provided story variables with system variables.
   * System variables win on key collision so buyers cannot spoof them.
   */
  buildVariablesMap(order: Order, ebook: Ebook): Record<string, string> {
    const allowedKeys = new Set(ebook.variables.map((v) => v.key));
    const storyVariables = Object.fromEntries(
      Object.entries(order.storyVariables ?? {}).filter(([key]) =>
        allowedKeys.has(key),
      ),
    );

    return {
      ...storyVariables,
      purchaseDate: this.formatPurchaseDate(order.createdAt),
      orderId: order.id.slice(-8),
      buyerEmail: order.buyerEmail,
    };
  }

  private formatPurchaseDate(date: Date): string {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }
}
