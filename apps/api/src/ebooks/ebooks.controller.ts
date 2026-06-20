import { Controller, Get, Param } from '@nestjs/common';
import { Ebook } from '../common/entities/ebook.entity';
import { EbooksService } from './ebooks.service';

@Controller('ebooks')
export class EbooksController {
  constructor(private readonly ebooksService: EbooksService) {}

  @Get(':slugOrId')
  getEbook(@Param('slugOrId') slugOrId: string): Promise<Ebook> {
    return this.ebooksService.getEbook(slugOrId);
  }
}
