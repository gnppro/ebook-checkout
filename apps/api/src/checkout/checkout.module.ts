import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import Stripe from 'stripe';
import { Redis } from 'ioredis';
import { Ebook } from '../common/entities/ebook.entity';
import { Order } from '../common/entities/order.entity';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { REDIS_CLIENT, STRIPE_CLIENT } from './checkout.constants';

@Module({
  imports: [TypeOrmModule.forFeature([Order, Ebook])],
  controllers: [CheckoutController],
  providers: [
    CheckoutService,
    {
      provide: STRIPE_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Stripe(config.getOrThrow<string>('STRIPE_SECRET_KEY'), {
          apiVersion: '2023-10-16',
        }),
    },
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Redis({
          host: config.get<string>('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
        }),
    },
  ],
  exports: [STRIPE_CLIENT],
})
export class CheckoutModule {}
