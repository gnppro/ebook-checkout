import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Ebook } from '../common/entities/ebook.entity';
import { EbooksService } from './ebooks.service';

describe('EbooksService', () => {
  let service: EbooksService;

  const ebookRepository = {
    findOneBy: jest.fn(),
  };

  const ebook: Partial<Ebook> = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    slug: 'test-ebook',
    title: 'Test Ebook',
    isActive: true,
    variables: [
      {
        key: 'heroName',
        label: 'Hero Name',
        placeholder: 'e.g. Alice',
        type: 'name',
        required: true,
      },
    ],
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        EbooksService,
        { provide: getRepositoryToken(Ebook), useValue: ebookRepository },
      ],
    }).compile();

    service = moduleRef.get(EbooksService);
  });

  it('looks up by id when given a UUID', async () => {
    ebookRepository.findOneBy.mockResolvedValue(ebook);

    const result = await service.getEbook(
      '550e8400-e29b-41d4-a716-446655440000',
    );

    expect(ebookRepository.findOneBy).toHaveBeenCalledWith({
      id: '550e8400-e29b-41d4-a716-446655440000',
      isActive: true,
    });
    expect(result).toBe(ebook);
  });

  it('looks up by slug when given a non-UUID value', async () => {
    ebookRepository.findOneBy.mockResolvedValue(ebook);

    const result = await service.getEbook('test-ebook');

    expect(ebookRepository.findOneBy).toHaveBeenCalledWith({
      slug: 'test-ebook',
      isActive: true,
    });
    expect(result).toBe(ebook);
  });

  it('returns the variables array with the ebook', async () => {
    ebookRepository.findOneBy.mockResolvedValue(ebook);

    const result = await service.getEbook('test-ebook');

    expect(result.variables).toHaveLength(1);
    expect(result.variables[0]?.key).toBe('heroName');
  });

  it('throws NotFoundException for an unknown slug', async () => {
    ebookRepository.findOneBy.mockResolvedValue(null);

    await expect(service.getEbook('unknown')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws NotFoundException for inactive ebooks', async () => {
    // The repository filters on isActive=true, so an inactive ebook
    // resolves to null exactly like a missing one.
    ebookRepository.findOneBy.mockResolvedValue(null);

    await expect(service.getEbook('test-ebook')).rejects.toThrow(
      NotFoundException,
    );
    expect(ebookRepository.findOneBy).toHaveBeenCalledWith({
      slug: 'test-ebook',
      isActive: true,
    });
  });
});
