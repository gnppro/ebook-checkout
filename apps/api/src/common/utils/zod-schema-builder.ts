import { z } from 'zod';
import { EbookVariable } from '../entities/ebook.entity';

/**
 * Hard cap on any story variable value, regardless of the ebook's own
 * maxLength config, so oversized payloads can't abuse PDF generation.
 */
export const MAX_VARIABLE_LENGTH = 500;

/**
 * Builds a strict Zod object schema from an ebook's variable definitions so
 * buyer-supplied storyVariables can be validated dynamically per ebook.
 * Unknown keys are rejected.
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

    const maxLength = Math.min(
      variable.maxLength ?? MAX_VARIABLE_LENGTH,
      MAX_VARIABLE_LENGTH,
    );
    field = field.max(maxLength, {
      message: `${variable.label} must be at most ${maxLength} characters`,
    });

    if (variable.pattern) {
      field = field.regex(new RegExp(variable.pattern), {
        message: `${variable.label} has an invalid format`,
      });
    }

    shape[variable.key] = variable.required ? field : field.optional();
  }

  return z.strictObject(shape);
}
