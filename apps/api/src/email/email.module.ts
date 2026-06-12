import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../common/entities/order.entity';
import { EmailService } from './email.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Order])],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
