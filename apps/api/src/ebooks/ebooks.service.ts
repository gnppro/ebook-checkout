import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ebook } from '../common/entities/ebook.entity';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class EbooksService {
  constructor(
    @InjectRepository(Ebook)
    private readonly ebookRepository: Repository<Ebook>,
  ) {}

  async getEbook(slugOrId: string): Promise<Ebook> {
    const ebook = await this.ebookRepository.findOneBy(
      UUID_PATTERN.test(slugOrId)
        ? { id: slugOrId, isActive: true }
        : { slug: slugOrId, isActive: true },
    );
    if (!ebook) {
      throw new NotFoundException('Ebook not found');
    }

    return ebook;
  }
}
