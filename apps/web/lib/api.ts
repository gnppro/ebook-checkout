import type {
  CheckoutSessionResponse,
  Ebook,
  Order,
  StoryVariables,
} from './types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parseError(response: Response): Promise<never> {
  let message = `Request failed with status ${response.status}`;
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (body.message) {
      message = Array.isArray(body.message)
        ? body.message.join(', ')
        : body.message;
    }
  } catch {
    // keep default message when body is not JSON
  }
  throw new ApiError(message, response.status);
}

export async function getEbook(slugOrId: string): Promise<Ebook> {
  const response = await fetch(
    `${API_BASE_URL}/ebooks/${encodeURIComponent(slugOrId)}`,
  );
  if (!response.ok) {
    return parseError(response);
  }
  return response.json() as Promise<Ebook>;
}

export async function createCheckoutSession(payload: {
  ebookId: string;
  storyVariables: StoryVariables;
  buyerEmail: string;
}): Promise<CheckoutSessionResponse> {
  const response = await fetch(`${API_BASE_URL}/checkout/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    return parseError(response);
  }
  return response.json() as Promise<CheckoutSessionResponse>;
}

export async function getOrder(orderToken: string): Promise<Order> {
  const response = await fetch(
    `${API_BASE_URL}/orders/${encodeURIComponent(orderToken)}`,
  );
  if (!response.ok) {
    return parseError(response);
  }
  return response.json() as Promise<Order>;
}

// The backend redirects this endpoint to the signed PDF URL, so a plain
// link navigation works without any CORS involvement.
export function getDownloadUrl(orderToken: string): string {
  return `${API_BASE_URL}/download/${encodeURIComponent(orderToken)}`;
}

export function formatPrice(amountInCents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(amountInCents / 100);
}
