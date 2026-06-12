'use client';

import { useMemo } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { buildZodSchema } from '../../lib/build-zod-schema';
import { getStoryExcerpt, parseExcerpt } from '../../lib/story-preview';
import type { Ebook, EbookVariable, StoryVariables } from '../../lib/types';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';

interface StoryFormStepProps {
  ebook: Ebook;
  defaultValues: StoryVariables;
  onSubmit: (values: StoryVariables) => void;
}

function StoryPreview({
  ebook,
  values,
}: {
  ebook: Ebook;
  values: StoryVariables;
}) {
  const segments = useMemo(
    () => parseExcerpt(getStoryExcerpt(ebook)),
    [ebook],
  );
  const labelByKey = useMemo(
    () =>
      Object.fromEntries(ebook.variables.map((v) => [v.key, v.label])) as Record<
        string,
        string
      >,
    [ebook.variables],
  );

  return (
    <div data-testid="story-preview" className="text-sm leading-relaxed">
      {segments.map((segment, index) =>
        segment.type === 'text' ? (
          <span key={index}>{segment.value}</span>
        ) : values[segment.key]?.trim() ? (
          <strong key={index} className="text-blue-700 dark:text-blue-400">
            {values[segment.key]}
          </strong>
        ) : (
          <em key={index} className="text-gray-400">
            [{labelByKey[segment.key] ?? segment.key}]
          </em>
        ),
      )}
    </div>
  );
}

function VariableField({
  variable,
  register,
  error,
}: {
  variable: EbookVariable;
  register: ReturnType<typeof useForm<StoryVariables>>['register'];
  error?: string;
}) {
  const fieldId = `story-${variable.key}`;
  const isLongText =
    variable.type === 'text' &&
    variable.maxLength !== undefined &&
    variable.maxLength > 100;
  const FieldComponent = isLongText ? Textarea : Input;

  return (
    <div className="space-y-2">
      <Label htmlFor={fieldId}>
        {variable.label}
        {variable.required && (
          <span aria-hidden="true" className="ml-0.5 text-red-500">
            *
          </span>
        )}
      </Label>
      <FieldComponent
        id={fieldId}
        placeholder={variable.placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        {...register(variable.key)}
      />
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export function StoryFormStep({
  ebook,
  defaultValues,
  onSubmit,
}: StoryFormStepProps) {
  const schema = useMemo(() => buildZodSchema(ebook.variables), [ebook.variables]);

  const form = useForm<StoryVariables>({
    // The schema shape is only known at runtime, so its inferred output is
    // Record<string, unknown>; all fields are strings per buildZodSchema.
    resolver: zodResolver(schema) as Resolver<StoryVariables>,
    defaultValues: Object.fromEntries(
      ebook.variables.map((v) => [v.key, defaultValues[v.key] ?? '']),
    ),
    mode: 'onTouched',
  });

  const watchedValues = form.watch();

  const handleValidSubmit = (values: StoryVariables) => {
    // Drop empty optional fields so the strict backend schema accepts the payload
    const cleaned = Object.fromEntries(
      Object.entries(values).filter(([, value]) => value !== ''),
    );
    onSubmit(cleaned);
  };

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <Card className="lg:w-2/3">
        <CardHeader>
          <CardTitle>Personalize “{ebook.title}”</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            onSubmit={form.handleSubmit(handleValidSubmit)}
            className="space-y-5"
          >
            {ebook.variables.map((variable) => (
              <VariableField
                key={variable.key}
                variable={variable}
                register={form.register}
                error={form.formState.errors[variable.key]?.message as
                  | string
                  | undefined}
              />
            ))}
            <Button type="submit" className="w-full sm:w-auto">
              Continue to Review
            </Button>
          </form>

          {/* Mobile: collapsible preview below the form */}
          <details className="mt-6 rounded-lg border border-gray-200 p-4 open:pb-4 dark:border-gray-800 lg:hidden">
            <summary className="cursor-pointer text-sm font-medium">
              Story preview
            </summary>
            <div className="mt-3">
              <StoryPreview ebook={ebook} values={watchedValues} />
            </div>
          </details>
        </CardContent>
      </Card>

      {/* Desktop: live preview sidebar */}
      <Card className="hidden lg:block lg:w-1/3 lg:self-start">
        <CardHeader>
          <CardTitle>Story preview</CardTitle>
        </CardHeader>
        <CardContent>
          <StoryPreview ebook={ebook} values={watchedValues} />
        </CardContent>
      </Card>
    </div>
  );
}
