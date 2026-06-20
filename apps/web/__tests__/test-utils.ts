import type { Ebook } from '../lib/types';

export const mockEbook: Ebook = {
  id: '11111111-2222-3333-4444-555555555555',
  slug: 'the-great-adventure',
  title: 'The Great Adventure',
  description: 'A personalized storybook.',
  coverImageUrl: 'https://placehold.co/600x800?text=Cover',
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
  ],
};
