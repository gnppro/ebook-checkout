import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../common/entities/order.entity';
import { StorageModule } from '../storage/storage.module';
import { EmailModule } from '../email/email.module';
import { PdfService } from './pdf.service';
import { PdfVariablesService } from './pdf-variables.service';
import { PdfProcessor } from './pdf.processor';
import { PDF_GENERATION_QUEUE } from './pdf.constants';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order]),
    BullModule.registerQueue({ name: PDF_GENERATION_QUEUE }),
    StorageModule,
    EmailModule,
  ],
  providers: [PdfService, PdfVariablesService, PdfProcessor],
  exports: [PdfService, PdfVariablesService],
})
export class PdfModule {}
