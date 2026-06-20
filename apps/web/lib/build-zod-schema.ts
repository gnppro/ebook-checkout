import { z } from 'zod';
import type { EbookVariable } from './types';

/**
 * Builds a strict Zod object schema from an ebook's variable definitions so
 * buyer-supplied storyVariables can be validated dynamically per ebook.
 * Unknown keys are rejected.
 *
 * Copied from apps/api/src/common/utils/zod-schema-builder.ts — keep in sync
 * so client-side validation matches what POST /checkout/session enforces.
 */
export function buildZodSchema(variables: EbookVariable[]) {
  const shape: Record<string, z.ZodType> = {};

  for (const variable of variables) {
    let field = z.string({ message: `${variable.label} must be a string` });

    if (variable.minLength !== undefined) {
      field = field.min(variable.minLength, {
        message: `${variable.label} must be at least ${variable.minLength} characters`,
      });
    } else if (variable.required) {
      field = field.min(1, { message: `${variable.label} is required` });
    }

    if (variable.maxLength !== undefined) {
      field = field.max(variable.maxLength, {
        message: `${variable.label} must be at most ${variable.maxLength} characters`,
      });
    }

    if (variable.pattern) {
      field = field.regex(new RegExp(variable.pattern), {
        message: `${variable.label} has an invalid format`,
      });
    }

    shape[variable.key] = variable.required ? field : field.optional();
  }

  return z.strictObject(shape);
}
