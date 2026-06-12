'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, formatPrice, getDownloadUrl, getOrder } from '../../lib/api';
import type { Order, OrderStatus } from '../../lib/types';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card';
import { Skeleton } from '../ui/skeleton';

const POLL_INTERVAL_MS = 5000;

const STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; variant: 'blue' | 'yellow' | 'green' | 'red' }
> = {
  pending_payment: {
    label: 'Payment received - preparing PDF',
    variant: 'blue',
  },
  payment_confirmed: {
    label: 'Payment received - preparing PDF',
    variant: 'blue',
  },
  pdf_processing: { label: 'Personalizing your eBook...', variant: 'yellow' },
  pdf_ready: { label: 'Your eBook is ready!', variant: 'green' },
  pdf_failed: {
    label: 'Something went wrong - contact support',
    variant: 'red',
  },
};

function isTerminalStatus(status: OrderStatus): boolean {
  return status === 'pdf_ready' || status === 'pdf_failed';
}

function formatExpiryDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(isoDate));
}

function LoadingSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <Skeleton className="h-48 w-32" />
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

function DownloadSection({
  orderToken,
  order,
  onDownload,
}: {
  orderToken: string;
  order: Order;
  onDownload: () => void;
}) {
  const limitReached = order.downloadCount >= order.maxDownloads;
  return (
    <div className="space-y-3">
      <Button
        size="lg"
        className="w-full sm:w-auto"
        disabled={limitReached}
        onClick={() => {
          window.open(getDownloadUrl(orderToken), '_blank', 'noopener');
          // Give the backend a moment to record the download before
          // refreshing the displayed count.
          setTimeout(onDownload, 1000);
        }}
      >
        Download My eBook
      </Button>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {order.downloadCount}/{order.maxDownloads} downloads used
        {limitReached && ' - download limit reached'}
      </p>
      {order.pdfSignedUrlExpiresAt && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Link expires on {formatExpiryDate(order.pdfSignedUrlExpiresAt)}
        </p>
      )}
    </div>
  );
}

export function OrderTracker({ orderToken }: { orderToken: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchOrder = useCallback(async () => {
    try {
      const data = await getOrder(orderToken);
      setOrder(data);
      setLoadError(null);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(
          error instanceof Error ? error.message : 'Failed to load your order',
        );
      }
    }
  }, [orderToken]);

  useEffect(() => {
    void fetchOrder();
  }, [fetchOrder]);

  const shouldPoll = order !== null && !isTerminalStatus(order.status);

  useEffect(() => {
    if (!shouldPoll || notFound) {
      return;
    }
    const intervalId = setInterval(() => {
      void fetchOrder();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [shouldPoll, notFound, fetchOrder]);

  if (notFound) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Link expired</AlertTitle>
        <AlertDescription>
          This link has expired. Contact support.
        </AlertDescription>
      </Alert>
    );
  }

  if (loadError && !order) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load your order</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  }

  if (!order) {
    return <LoadingSkeleton />;
  }

  const status = STATUS_CONFIG[order.status];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="text-xl">{order.ebookTitle}</CardTitle>
            <CardDescription className="mt-1.5">
              Order confirmation for {order.buyerEmail}
            </CardDescription>
          </div>
          <Badge variant={status.variant} role="status">
            {status.label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-6 sm:flex-row">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote cover URLs are not allowlisted in next.config */}
        <img
          src={order.ebookCoverUrl}
          alt={`Cover of ${order.ebookTitle}`}
          className="w-32 self-center rounded-md shadow sm:self-start"
        />
        <div className="flex-1 space-y-4">
          <p className="text-lg font-semibold">
            {formatPrice(order.amountTotal, order.currency)}
          </p>
          {order.status === 'pdf_ready' && (
            <DownloadSection
              orderToken={orderToken}
              order={order}
              onDownload={() => void fetchOrder()}
            />
          )}
          {order.status === 'pdf_failed' && (
            <Alert variant="destructive">
              <AlertTitle>Personalization failed</AlertTitle>
              <AlertDescription>
                Something went wrong while preparing your eBook. Please contact
                support and we will sort it out.
              </AlertDescription>
            </Alert>
          )}
          {!isTerminalStatus(order.status) && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              This page refreshes automatically while we prepare your
              personalized eBook.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
