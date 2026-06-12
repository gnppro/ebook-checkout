import { buildZodSchema } from './zod-schema-builder';
import { EbookVariable } from '../entities/ebook.entity';

describe('buildZodSchema', () => {
  const variables: EbookVariable[] = [
    {
      key: 'heroName',
      label: 'Hero Name',
      placeholder: 'e.g. Alice',
      type: 'name',
      required: true,
      minLength: 2,
      maxLength: 30,
    },
    {
      key: 'city',
      label: 'City',
      placeholder: 'e.g. Paris',
      type: 'city',
      required: false,
      pattern: '^[A-Za-z ]+$',
    },
  ];

  it('accepts valid input', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'Alice',
      city: 'Paris',
    });
    expect(result.success).toBe(true);
  });

  it('allows omitting optional variables', () => {
    const result = buildZodSchema(variables).safeParse({ heroName: 'Alice' });
    expect(result.success).toBe(true);
  });

  it('rejects missing required variables', () => {
    const result = buildZodSchema(variables).safeParse({ city: 'Paris' });
    expect(result.success).toBe(false);
  });

  it('rejects values shorter than minLength', () => {
    const result = buildZodSchema(variables).safeParse({ heroName: 'A' });
    expect(result.success).toBe(false);
  });

  it('rejects values longer than maxLength', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'A'.repeat(31),
    });
    expect(result.success).toBe(false);
  });

  it('rejects values failing the pattern', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'Alice',
      city: 'Paris123',
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown keys', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'Alice',
      extra: 'nope',
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty string for required variable without minLength', () => {
    const result = buildZodSchema([
      {
        key: 'note',
        label: 'Note',
        placeholder: '',
        type: 'text',
        required: true,
      },
    ]).safeParse({ note: '' });
    expect(result.success).toBe(false);
  });
});
