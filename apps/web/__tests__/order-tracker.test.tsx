import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { OrderTracker } from '../components/order/order-tracker';
import { ApiError } from '../lib/api';
import type { Order } from '../lib/types';

const getOrder = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, getOrder };
});

const baseOrder: Order = {
  status: 'pdf_processing',
  ebookTitle: 'The Great Adventure',
  ebookCoverUrl: 'https://placehold.co/600x800?text=Cover',
  amountTotal: 1999,
  currency: 'usd',
  buyerEmail: 'j***@example.com',
  pdfSignedUrl: null,
  downloadCount: 0,
  maxDownloads: 10,
  pdfSignedUrlExpiresAt: null,
};

describe('OrderTracker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getOrder.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function flushInitialFetch() {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }

  it('shows a loading skeleton during the initial fetch', () => {
    getOrder.mockReturnValue(new Promise(() => {}));
    const { container } = render(<OrderTracker orderToken="tok_abc" />);

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders the order summary and processing badge', async () => {
    getOrder.mockResolvedValue(baseOrder);
    render(<OrderTracker orderToken="tok_abc" />);
    await flushInitialFetch();

    expect(screen.getByText('The Great Adventure')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText(/j\*\*\*@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Personalizing your eBook...',
    );
    expect(
      screen.queryByRole('button', { name: /download my ebook/i }),
    ).not.toBeInTheDocument();
  });

  it('polls every 5 seconds and stops once the status is terminal', async () => {
    getOrder
      .mockResolvedValueOnce(baseOrder)
      .mockResolvedValue({
        ...baseOrder,
        status: 'pdf_ready',
        pdfSignedUrl: 'https://files.example.com/signed.pdf',
        pdfSignedUrlExpiresAt: '2026-06-19T12:00:00.000Z',
      });
    render(<OrderTracker orderToken="tok_abc" />);
    await flushInitialFetch();
    expect(getOrder).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(getOrder).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your eBook is ready!',
    );
    expect(
      screen.getByRole('button', { name: /download my ebook/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('0/10 downloads used')).toBeInTheDocument();
    expect(screen.getByText(/link expires on/i)).toBeInTheDocument();

    // Terminal state: no further polling.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(getOrder).toHaveBeenCalledTimes(2);
  });

  it('shows a red badge without a download button when the PDF failed', async () => {
    getOrder.mockResolvedValue({ ...baseOrder, status: 'pdf_failed' });
    render(<OrderTracker orderToken="tok_abc" />);
    await flushInitialFetch();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Something went wrong - contact support',
    );
    expect(
      screen.queryByRole('button', { name: /download my ebook/i }),
    ).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(getOrder).toHaveBeenCalledTimes(1);
  });

  it('disables the download button when the limit is reached', async () => {
    getOrder.mockResolvedValue({
      ...baseOrder,
      status: 'pdf_ready',
      pdfSignedUrl: 'https://files.example.com/signed.pdf',
      downloadCount: 10,
    });
    render(<OrderTracker orderToken="tok_abc" />);
    await flushInitialFetch();

    expect(
      screen.getByRole('button', { name: /download my ebook/i }),
    ).toBeDisabled();
    expect(screen.getByText(/10\/10 downloads used/)).toBeInTheDocument();
  });

  it('shows the expired message on a 404 and does not poll', async () => {
    getOrder.mockRejectedValue(new ApiError('Order not found or expired', 404));
    render(<OrderTracker orderToken="tok_gone" />);
    await flushInitialFetch();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This link has expired. Contact support.',
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(getOrder).toHaveBeenCalledTimes(1);
  });

  it('clears the polling interval on unmount', async () => {
    getOrder.mockResolvedValue(baseOrder);
    const { unmount } = render(<OrderTracker orderToken="tok_abc" />);
    await flushInitialFetch();
    expect(getOrder).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(getOrder).toHaveBeenCalledTimes(1);
  });
});
