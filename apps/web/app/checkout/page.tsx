'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getEbook } from '../../lib/api';
import type { Ebook, StoryVariables } from '../../lib/types';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Skeleton } from '../../components/ui/skeleton';
import { StoryFormStep } from '../../components/checkout/story-form-step';
import { OrderReviewStep } from '../../components/checkout/order-review-step';
import { PaymentStep } from '../../components/checkout/payment-step';

const DEFAULT_EBOOK_SLUG = 'the-great-adventure';

const STEPS = [
  { number: 1, label: 'Personalize' },
  { number: 2, label: 'Review' },
  { number: 3, label: 'Payment' },
] as const;

function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <ol className="mb-8 flex items-center justify-center gap-2 sm:gap-4">
      {STEPS.map((step, index) => (
        <li key={step.number} className="flex items-center gap-2 sm:gap-4">
          {index > 0 && (
            <span
              aria-hidden="true"
              className="h-px w-6 bg-gray-300 dark:bg-gray-700 sm:w-12"
            />
          )}
          <span
            className={`flex items-center gap-2 text-sm ${
              step.number === currentStep
                ? 'font-semibold'
                : 'text-gray-500 dark:text-gray-400'
            }`}
            aria-current={step.number === currentStep ? 'step' : undefined}
          >
            <span
              className={`flex size-7 items-center justify-center rounded-full border text-xs ${
                step.number <= currentStep
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-gray-300 dark:border-gray-700'
              }`}
            >
              {step.number}
            </span>
            <span className="hidden sm:inline">{step.label}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function CheckoutWizard() {
  const searchParams = useSearchParams();
  const ebookSlug = searchParams.get('ebook') ?? DEFAULT_EBOOK_SLUG;

  // Wizard state machine: step 1 (personalize) -> 2 (review) -> 3 (payment)
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [storyVariables, setStoryVariables] = useState<StoryVariables>({});
  const [buyerEmail, setBuyerEmail] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [orderToken, setOrderToken] = useState('');

  const [ebook, setEbook] = useState<Ebook | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setEbook(null);
    setLoadError(null);
    getEbook(ebookSlug)
      .then((data) => {
        if (!cancelled) setEbook(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : 'Failed to load ebook',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ebookSlug]);

  const handleStoryFormSubmit = useCallback((values: StoryVariables) => {
    setStoryVariables(values);
    setStep(2);
  }, []);

  const handleEditStory = useCallback(() => {
    setStep(1);
  }, []);

  const handleSessionCreated = useCallback(
    (params: { email: string; clientSecret: string; orderToken: string }) => {
      setBuyerEmail(params.email);
      setClientSecret(params.clientSecret);
      setOrderToken(params.orderToken);
      setStep(3);
    },
    [],
  );

  if (loadError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load the ebook</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  }

  if (!ebook) {
    return (
      <div aria-busy="true" className="space-y-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-1/2" />
      </div>
    );
  }

  return (
    <>
      <StepIndicator currentStep={step} />
      {step === 1 && (
        <StoryFormStep
          ebook={ebook}
          defaultValues={storyVariables}
          onSubmit={handleStoryFormSubmit}
        />
      )}
      {step === 2 && (
        <OrderReviewStep
          ebook={ebook}
          storyVariables={storyVariables}
          defaultEmail={buyerEmail}
          onEdit={handleEditStory}
          onSessionCreated={handleSessionCreated}
        />
      )}
      {step === 3 && (
        <PaymentStep
          ebook={ebook}
          clientSecret={clientSecret}
          orderToken={orderToken}
        />
      )}
    </>
  );
}

export default function CheckoutPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <h1 className="mb-6 text-center text-2xl font-bold sm:text-3xl">
        Checkout
      </h1>
      <Suspense fallback={null}>
        <CheckoutWizard />
      </Suspense>
    </main>
  );
}
