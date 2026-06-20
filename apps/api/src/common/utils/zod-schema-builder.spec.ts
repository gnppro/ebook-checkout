import { buildZodSchema, MAX_VARIABLE_LENGTH } from './zod-schema-builder';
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

  it('accepts values exactly at the minLength boundary', () => {
    const result = buildZodSchema(variables).safeParse({ heroName: 'Al' });
    expect(result.success).toBe(true);
  });

  it('accepts values exactly at the maxLength boundary', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'A'.repeat(30),
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-string values', () => {
    const result = buildZodSchema(variables).safeParse({ heroName: 42 });
    expect(result.success).toBe(false);
  });

  it('rejects null for required variables', () => {
    const result = buildZodSchema(variables).safeParse({ heroName: null });
    expect(result.success).toBe(false);
  });

  it('returns an empty schema for an empty variables array', () => {
    const result = buildZodSchema([]).safeParse({});
    expect(result.success).toBe(true);
  });

  it('includes the variable label in required error messages', () => {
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
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Note is required');
    }
  });

  it('includes the variable label and limit in minLength error messages', () => {
    const result = buildZodSchema(variables).safeParse({ heroName: 'A' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'Hero Name must be at least 2 characters',
      );
    }
  });

  it('includes the variable label in pattern error messages', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'Alice',
      city: 'Paris123',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'City has an invalid format',
      );
    }
  });

  it('parse() throws on invalid input', () => {
    expect(() => buildZodSchema(variables).parse({ heroName: '' })).toThrow();
  });

  it('parse() returns the validated value on valid input', () => {
    const parsed = buildZodSchema(variables).parse({ heroName: 'Alice' });
    expect(parsed).toEqual({ heroName: 'Alice' });
  });

  it('applies all validators together on a single field', () => {
    const schema = buildZodSchema([
      {
        key: 'code',
        label: 'Code',
        placeholder: '',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 5,
        pattern: '^[A-Z]+$',
      },
    ]);
    expect(schema.safeParse({ code: 'AB' }).success).toBe(false); // too short
    expect(schema.safeParse({ code: 'ABCDEF' }).success).toBe(false); // too long
    expect(schema.safeParse({ code: 'abc' }).success).toBe(false); // pattern
    expect(schema.safeParse({ code: 'ABC' }).success).toBe(true);
  });

  it('handles patterns with special regex characters', () => {
    const schema = buildZodSchema([
      {
        key: 'date',
        label: 'Date',
        placeholder: '',
        type: 'date',
        required: true,
        pattern: '^\\d{4}-\\d{2}-\\d{2}$',
      },
    ]);
    expect(schema.safeParse({ date: '2026-06-12' }).success).toBe(true);
    expect(schema.safeParse({ date: '12/06/2026' }).success).toBe(false);
  });

  it('validates an optional variable when a value is provided', () => {
    const result = buildZodSchema(variables).safeParse({
      heroName: 'Alice',
      city: 'New York',
    });
    expect(result.success).toBe(true);
  });

  it('caps values at MAX_VARIABLE_LENGTH when no maxLength is configured', () => {
    const schema = buildZodSchema([
      {
        key: 'note',
        label: 'Note',
        placeholder: '',
        type: 'text',
        required: true,
      },
    ]);
    expect(
      schema.safeParse({ note: 'A'.repeat(MAX_VARIABLE_LENGTH) }).success,
    ).toBe(true);
    expect(
      schema.safeParse({ note: 'A'.repeat(MAX_VARIABLE_LENGTH + 1) }).success,
    ).toBe(false);
  });

  it('clamps configured maxLength values above the hard cap', () => {
    const schema = buildZodSchema([
      {
        key: 'note',
        label: 'Note',
        placeholder: '',
        type: 'text',
        required: true,
        maxLength: 10_000,
      },
    ]);
    const result = schema.safeParse({
      note: 'A'.repeat(MAX_VARIABLE_LENGTH + 1),
    });
    expect(result.success).toBe(false);
  });

  it('applies minLength to optional variables when a value is provided', () => {
    const schema = buildZodSchema([
      {
        key: 'nickname',
        label: 'Nickname',
        placeholder: '',
        type: 'text',
        required: false,
        minLength: 2,
      },
    ]);
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ nickname: 'X' }).success).toBe(false);
    expect(schema.safeParse({ nickname: 'Xo' }).success).toBe(true);
  });
});
