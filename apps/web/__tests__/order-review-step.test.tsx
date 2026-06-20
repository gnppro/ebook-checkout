import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrderReviewStep } from '../components/checkout/order-review-step';
import { mockEbook } from './test-utils';

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: React.ComponentProps<'img'>) => <img alt="" {...props} />,
}));

const createCheckoutSession = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  createCheckoutSession,
}));

const storyVariables = { protagonistName: 'Emma', city: 'Barcelona' };

type OrderReviewProps = React.ComponentProps<typeof OrderReviewStep>;

function renderStep(
  overrides: Partial<Pick<OrderReviewProps, 'onEdit' | 'onSessionCreated'>> = {},
) {
  const onEdit = overrides.onEdit ?? vi.fn();
  const onSessionCreated = overrides.onSessionCreated ?? vi.fn();
  render(
    <OrderReviewStep
      ebook={mockEbook}
      storyVariables={storyVariables}
      defaultEmail=""
      onEdit={onEdit}
      onSessionCreated={onSessionCreated}
    />,
  );
  return { onEdit, onSessionCreated };
}

describe('OrderReviewStep', () => {
  beforeEach(() => {
    createCheckoutSession.mockReset();
  });

  it('renders the order summary with cover, variables, and price', () => {
    renderStep();

    expect(
      screen.getByRole('img', { name: /cover of the great adventure/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Emma')).toBeInTheDocument();
    expect(screen.getByText('Barcelona')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
  });

  it('shows an error for an invalid email and does not call the API', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.click(
      screen.getByRole('button', { name: /proceed to payment/i }),
    );

    expect(
      await screen.findByText(/please enter a valid email address/i),
    ).toBeInTheDocument();
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('creates a checkout session and reports clientSecret + orderToken', async () => {
    createCheckoutSession.mockResolvedValue({
      sessionId: 'pi_123',
      clientSecret: 'pi_123_secret',
      orderToken: 'tok_abc',
      amountTotal: 1999,
      currency: 'usd',
    });
    const user = userEvent.setup();
    const { onSessionCreated } = renderStep();

    await user.type(screen.getByLabelText(/email/i), 'buyer@example.com');
    await user.click(
      screen.getByRole('button', { name: /proceed to payment/i }),
    );

    expect(createCheckoutSession).toHaveBeenCalledWith({
      ebookId: mockEbook.id,
      storyVariables,
      buyerEmail: 'buyer@example.com',
    });
    expect(onSessionCreated).toHaveBeenCalledWith({
      email: 'buyer@example.com',
      clientSecret: 'pi_123_secret',
      orderToken: 'tok_abc',
    });
  });

  it('shows a destructive alert when the API call fails', async () => {
    createCheckoutSession.mockRejectedValue(new Error('Invalid story variables'));
    const user = userEvent.setup();
    renderStep();

    await user.type(screen.getByLabelText(/email/i), 'buyer@example.com');
    await user.click(
      screen.getByRole('button', { name: /proceed to payment/i }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid story variables',
    );
  });

  it('calls onEdit when the Edit button is clicked', async () => {
    const user = userEvent.setup();
    const { onEdit } = renderStep();

    await user.click(screen.getByRole('button', { name: /edit/i }));

    expect(onEdit).toHaveBeenCalled();
  });
});
