import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../common/entities/order.entity';
import { CheckoutModule } from '../checkout/checkout.module';
import { EmailModule } from '../email/email.module';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { PDF_GENERATION_QUEUE } from './webhooks.constants';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order]),
    BullModule.registerQueue({ name: PDF_GENERATION_QUEUE }),
    CheckoutModule,
    EmailModule,
  ],
  controllers: [WebhooksController],
  providers: [WebhooksService],
})
export class WebhooksModule {}
