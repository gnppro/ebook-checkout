import type { Ebook } from './types';

// Demo story excerpts keyed by ebook slug. Placeholders use the same
// {{key}} convention as the PDF templates.
const EXCERPTS_BY_SLUG: Record<string, string> = {
  'the-great-adventure':
    'Once upon a time, {{protagonistName}} lived in the wonderful city of {{city}}. Every morning, {{protagonistName}} and their loyal companion {{petName}} dreamed of a great adventure beyond the rooftops — and today, that adventure was finally about to begin…',
};

export function getStoryExcerpt(ebook: Ebook): string {
  const excerpt = EXCERPTS_BY_SLUG[ebook.slug];
  if (excerpt) {
    return excerpt;
  }
  // Generic fallback so any ebook gets a live preview of its variables.
  const intro = ebook.variables
    .map((variable) => `${variable.label}: {{${variable.key}}}`)
    .join('. ');
  return `Your personalized story awaits. ${intro}.`;
}

export type ExcerptSegment =
  | { type: 'text'; value: string }
  | { type: 'variable'; key: string };

/**
 * Splits an excerpt into literal text and {{key}} variable segments so the
 * preview can style filled vs. pending placeholders differently.
 */
export function parseExcerpt(excerpt: string): ExcerptSegment[] {
  const segments: ExcerptSegment[] = [];
  const pattern = /\{\{(\w+)\}\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(excerpt)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: excerpt.slice(lastIndex, match.index) });
    }
    segments.push({ type: 'variable', key: match[1] as string });
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < excerpt.length) {
    segments.push({ type: 'text', value: excerpt.slice(lastIndex) });
  }
  return segments;
}
