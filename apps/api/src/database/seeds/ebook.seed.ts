import { AppDataSource } from '../data-source';
import { Ebook } from '../../common/entities/ebook.entity';

const sampleEbook: Partial<Ebook> = {
  slug: 'the-great-adventure',
  title: 'The Great Adventure',
  description:
    'A personalized storybook where your child becomes the hero of an unforgettable journey through magical lands.',
  coverImageUrl: 'https://placehold.co/600x800?text=The+Great+Adventure',
  pdfTemplatePath: 'templates/the-great-adventure.pdf',
  priceInCents: 1999,
  currency: 'usd',
  isActive: true,
  variables: [
    {
      key: 'protagonistName',
      label: 'Protagonist Name',
      placeholder: 'e.g. Emma',
      type: 'name',
      required: true,
      minLength: 2,
      maxLength: 50,
    },
    {
      key: 'city',
      label: 'Home City',
      placeholder: 'e.g. Barcelona',
      type: 'city',
      required: false,
      maxLength: 80,
    },
    {
      key: 'petName',
      label: 'Pet Name',
      placeholder: 'e.g. Rex',
      type: 'text',
      required: false,
      maxLength: 50,
    },
  ],
};

async function seed(): Promise<void> {
  await AppDataSource.initialize();
  try {
    const repo = AppDataSource.getRepository(Ebook);
    const existing = await repo.findOneBy({ slug: sampleEbook.slug! });
    if (existing) {
      console.log(
        `Ebook "${sampleEbook.slug}" already seeded (id=${existing.id}), skipping.`,
      );
      return;
    }
    const ebook = await repo.save(repo.create(sampleEbook));
    console.log(`Seeded ebook "${ebook.slug}" (id=${ebook.id}).`);
  } finally {
    await AppDataSource.destroy();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
