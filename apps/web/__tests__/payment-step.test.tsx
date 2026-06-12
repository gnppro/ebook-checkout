import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentStep } from '../components/checkout/payment-step';
import { mockEbook } from './test-utils';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

const confirmPayment = vi.hoisted(() => vi.fn());
vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="stripe-elements">{children}</div>
  ),
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => ({ confirmPayment }),
  useElements: () => ({}),
}));

vi.mock('@stripe/stripe-js', () => ({
  loadStripe: vi.fn().mockResolvedValue({}),
}));

describe('PaymentStep', () => {
  beforeEach(() => {
    push.mockReset();
    confirmPayment.mockReset();
  });

  it('renders Stripe Elements with the payment element and pay button', () => {
    render(
      <PaymentStep
        ebook={mockEbook}
        clientSecret="pi_123_secret"
        orderToken="tok_abc"
      />,
    );

    expect(screen.getByTestId('stripe-elements')).toBeInTheDocument();
    expect(screen.getByTestId('payment-element')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /pay \$19\.99/i }),
    ).toBeInTheDocument();
  });

  it('navigates to the order page after a successful payment', async () => {
    confirmPayment.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <PaymentStep
        ebook={mockEbook}
        clientSecret="pi_123_secret"
        orderToken="tok_abc"
      />,
    );

    await user.click(screen.getByRole('button', { name: /pay/i }));

    expect(confirmPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        redirect: 'if_required',
        confirmParams: expect.objectContaining({
          return_url: expect.stringContaining('/order/tok_abc'),
        }),
      }),
    );
    expect(push).toHaveBeenCalledWith('/order/tok_abc');
  });

  it('shows a destructive alert when payment fails', async () => {
    confirmPayment.mockResolvedValue({
      error: { message: 'Your card was declined.' },
    });
    const user = userEvent.setup();
    render(
      <PaymentStep
        ebook={mockEbook}
        clientSecret="pi_123_secret"
        orderToken="tok_abc"
      />,
    );

    await user.click(screen.getByRole('button', { name: /pay/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your card was declined.',
    );
    expect(push).not.toHaveBeenCalled();
  });
});
