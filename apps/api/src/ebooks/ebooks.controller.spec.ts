import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Ebook } from '../common/entities/ebook.entity';
import { EbooksController } from './ebooks.controller';
import { EbooksService } from './ebooks.service';

describe('EbooksController', () => {
  let controller: EbooksController;

  const ebooksService = {
    getEbook: jest.fn(),
  };

  const ebook: Partial<Ebook> = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    slug: 'test-ebook',
    title: 'Test Ebook',
    isActive: true,
    variables: [],
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      controllers: [EbooksController],
      providers: [{ provide: EbooksService, useValue: ebooksService }],
    }).compile();

    controller = moduleRef.get(EbooksController);
  });

  it('returns the ebook for a slug', async () => {
    ebooksService.getEbook.mockResolvedValue(ebook);

    await expect(controller.getEbook('test-ebook')).resolves.toBe(ebook);
    expect(ebooksService.getEbook).toHaveBeenCalledWith('test-ebook');
  });

  it('returns the ebook for a UUID', async () => {
    ebooksService.getEbook.mockResolvedValue(ebook);

    await expect(
      controller.getEbook('550e8400-e29b-41d4-a716-446655440000'),
    ).resolves.toBe(ebook);
    expect(ebooksService.getEbook).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('propagates NotFoundException from the service', async () => {
    ebooksService.getEbook.mockRejectedValue(
      new NotFoundException('Ebook not found'),
    );

    await expect(controller.getEbook('unknown')).rejects.toThrow(
      NotFoundException,
    );
  });
});
