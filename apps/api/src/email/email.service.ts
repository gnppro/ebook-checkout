import { Injectable, Logger } from '@nestjs/common';
import { Order } from '../common/entities/order.entity';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  // Stub: real email delivery is implemented in a later task
  sendReceipt(order: Order): Promise<void> {
    this.logger.log(
      `Receipt email requested for order ${order.id} (${order.buyerEmail})`,
    );
    return Promise.resolve();
  }
}
