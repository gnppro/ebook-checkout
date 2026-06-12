'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { formatPrice } from '../../lib/api';
import type { Ebook } from '../../lib/types';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';

let stripePromise: Promise<Stripe | null> | null = null;

function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = loadStripe(
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
    );
  }
  return stripePromise;
}

interface PaymentStepProps {
  ebook: Ebook;
  clientSecret: string;
  orderToken: string;
}

function PaymentForm({ ebook, orderToken }: Omit<PaymentStepProps, 'clientSecret'>) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stripe || !elements) {
      return;
    }

    setIsSubmitting(true);
    setPaymentError(null);

    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/order/${orderToken}`,
      },
      redirect: 'if_required',
    });

    if (error) {
      setPaymentError(
        error.message ?? 'Payment failed. Please check your card details.',
      );
      setIsSubmitting(false);
      return;
    }

    router.push(`/order/${orderToken}`);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <PaymentElement />
      {paymentError && (
        <Alert variant="destructive">
          <AlertTitle>Payment failed</AlertTitle>
          <AlertDescription>{paymentError}</AlertDescription>
        </Alert>
      )}
      <Button
        type="submit"
        loading={isSubmitting}
        disabled={!stripe || !elements}
        className="w-full"
      >
        Pay {formatPrice(ebook.priceInCents, ebook.currency)}
      </Button>
    </form>
  );
}

export function PaymentStep({ ebook, clientSecret, orderToken }: PaymentStepProps) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>Payment</CardTitle>
      </CardHeader>
      <CardContent>
        {clientSecret ? (
          <Elements stripe={getStripe()} options={{ clientSecret }}>
            <PaymentForm ebook={ebook} orderToken={orderToken} />
          </Elements>
        ) : (
          <div aria-busy="true" className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
