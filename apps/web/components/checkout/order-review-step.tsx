'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createCheckoutSession, formatPrice } from '../../lib/api';
import type { Ebook, StoryVariables } from '../../lib/types';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

const emailSchema = z.object({
  email: z
    .string()
    .min(1, { message: 'Email is required' })
    .email({ message: 'Please enter a valid email address' }),
});

type EmailFormValues = z.infer<typeof emailSchema>;

interface OrderReviewStepProps {
  ebook: Ebook;
  storyVariables: StoryVariables;
  defaultEmail: string;
  onEdit: () => void;
  onSessionCreated: (params: {
    email: string;
    clientSecret: string;
    orderToken: string;
  }) => void;
}

export function OrderReviewStep({
  ebook,
  storyVariables,
  defaultEmail,
  onEdit,
  onSessionCreated,
}: OrderReviewStepProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<EmailFormValues>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: defaultEmail },
    mode: 'onTouched',
  });

  const handleProceedToPayment = async ({ email }: EmailFormValues) => {
    setSubmitError(null);
    try {
      const session = await createCheckoutSession({
        ebookId: ebook.id,
        storyVariables,
        buyerEmail: email,
      });
      onSessionCreated({
        email,
        clientSecret: session.clientSecret,
        orderToken: session.orderToken,
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Failed to start payment. Please try again.',
      );
    }
  };

  const variablesWithValues = ebook.variables
    .map((variable) => ({
      label: variable.label,
      value: storyVariables[variable.key],
    }))
    .filter(
      (entry): entry is { label: string; value: string } => !!entry.value,
    );

  const emailError = form.formState.errors.email?.message;
  const isSubmitting = form.formState.isSubmitting;

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle>Review your order</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row">
          <Image
            src={ebook.coverImageUrl}
            alt={`Cover of ${ebook.title}`}
            width={120}
            height={160}
            className="mx-auto rounded-md border border-gray-200 object-cover dark:border-gray-800 sm:mx-0"
          />
          <div className="flex-1 space-y-2">
            <h3 className="text-lg font-semibold">{ebook.title}</h3>
            <dl className="space-y-1 text-sm">
              {variablesWithValues.map((entry) => (
                <div key={entry.label} className="flex gap-2">
                  <dt className="text-gray-500 dark:text-gray-400">
                    {entry.label}:
                  </dt>
                  <dd className="font-medium">{entry.value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-lg font-semibold">
              {formatPrice(ebook.priceInCents, ebook.currency)}
            </p>
          </div>
        </div>

        <form
          id="order-review-form"
          noValidate
          onSubmit={form.handleSubmit(handleProceedToPayment)}
          className="space-y-2"
        >
          <Label htmlFor="buyer-email">Email for your download link</Label>
          <Input
            id="buyer-email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? 'buyer-email-error' : undefined}
            {...form.register('email')}
          />
          {emailError && (
            <p id="buyer-email-error" role="alert" className="text-sm text-red-600">
              {emailError}
            </p>
          )}
        </form>

        {submitError && (
          <Alert variant="destructive">
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        )}
      </CardContent>
      <CardFooter className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          onClick={onEdit}
          disabled={isSubmitting}
          className="w-full sm:w-auto"
        >
          Edit
        </Button>
        <Button
          type="submit"
          form="order-review-form"
          loading={isSubmitting}
          className="w-full sm:w-auto"
        >
          Proceed to Payment
        </Button>
      </CardFooter>
    </Card>
  );
}
