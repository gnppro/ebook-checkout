import { maskEmail } from './mask-email';

describe('maskEmail', () => {
  it('shows first 3 chars of the local part plus domain', () => {
    expect(maskEmail('john.doe@example.com')).toBe('joh***@example.com');
  });

  it('handles local parts shorter than 3 chars', () => {
    expect(maskEmail('ab@example.com')).toBe('ab***@example.com');
  });

  it('handles strings without a domain', () => {
    expect(maskEmail('johndoe')).toBe('joh***');
  });
});
