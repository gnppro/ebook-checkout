import { Client } from 'pg';
import type { FrameLocator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

export const API_BASE_URL =
  process.env.E2E_API_BASE_URL ?? 'http://localhost:8000';

/** Slug seeded by apps/api/src/database/seeds/ebook.seed.ts. */
export const SEEDED_EBOOK_SLUG = 'the-great-adventure';

/** Stripe test cards — https://docs.stripe.com/testing#cards. */
export const STRIPE_CARDS = {
  /** Always succeeds. */
  success: '4242424242424242',
  /** Always declined with a generic `card_declined` error. */
  declined: '4000000000000002',
} as const;

/** Valid story variable values matching the seeded ebook's schema. */
export const VALID_STORY_VARIABLES = {
  protagonistName: 'Emma',
  city: 'Barcelona',
  petName: 'Rex',
} as const;

export function uniqueEmail(): string {
  return `e2e+${Date.now()}@example.com`;
}

/**
 * Fill the Stripe Payment Element. Card data lives inside cross-origin
 * iframes, so we reach into the embedded frames by their accessible labels.
 */
export async function fillStripeCard(
  page: Page,
  cardNumber: string,
): Promise<void> {
  // The Payment Element renders a single iframe in "card" mode.
  const stripeFrame: FrameLocator = page.frameLocator(
    'iframe[name^="__privateStripeFrame"]',
  );

  await stripeFrame
    .getByPlaceholder('1234 1234 1234 1234')
    .fill(cardNumber);
  await stripeFrame.getByPlaceholder('MM / YY').fill('12 / 34');
  await stripeFrame.getByPlaceholder('CVC').fill('123');

  // ZIP appears for some locales; fill it only when present.
  const zip = stripeFrame.getByPlaceholder('ZIP');
  if (await zip.count()) {
    await zip.fill('12345');
  }
}

/**
 * Poll the order status badge until it reaches a terminal state. Returns the
 * visible status label text once the spinner-style polling completes.
 */
export async function waitForOrderReady(page: Page): Promise<void> {
  await expect(page.getByText('Your eBook is ready!')).toBeVisible({
    // The PDF queue + Stripe webhook round-trip can take a while end-to-end.
    timeout: 90_000,
  });
}

/**
 * Connect to the test database using the same env vars the API reads
 * (DATABASE_HOST/PORT/USER/PASSWORD/NAME, see apps/api/src/database/data-source.ts).
 */
async function withDbClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
    user: process.env.DATABASE_USER ?? 'postgres',
    password: process.env.DATABASE_PASSWORD ?? 'postgres',
    database: process.env.DATABASE_NAME ?? 'ebook_checkout',
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/**
 * Insert a PDF-ready order whose signed URL already expired, so the API's
 * isExpired() guard (apps/api/src/orders/orders.service.ts) treats it as gone.
 * Returns the order token to visit at /order/:token.
 */
export async function createExpiredOrder(): Promise<string> {
  const orderToken = `e2eexp${Date.now().toString(36)}`.slice(0, 32);
  return withDbClient(async (client) => {
    const ebook = await client.query<{ id: string }>(
      'SELECT id FROM ebook WHERE slug = $1 LIMIT 1',
      [SEEDED_EBOOK_SLUG],
    );
    if (ebook.rowCount === 0) {
      throw new Error(
        `Seeded ebook "${SEEDED_EBOOK_SLUG}" not found. Run: npm run seed --workspace api`,
      );
    }

    await client.query(
      `INSERT INTO "order"
         ("orderToken", "buyerEmail", "ebookId", "storyVariables",
          "stripePaymentIntentId", "amountTotal", "currency", "status",
          "pdfKey", "pdfSignedUrl", "pdfSignedUrlExpiresAt",
          "downloadCount", "maxDownloads")
       VALUES
         ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        orderToken,
        'expired@example.com',
        ebook.rows[0].id,
        JSON.stringify(VALID_STORY_VARIABLES),
        `pi_e2e_${orderToken}`,
        1999,
        'usd',
        'pdf_ready',
        `pdfs/${orderToken}.pdf`,
        'https://example.com/expired.pdf',
        new Date(Date.now() - 60_000).toISOString(),
        0,
        10,
      ],
    );
    return orderToken;
  });
}

/** Remove a test order created via createExpiredOrder(). */
export async function deleteOrder(orderToken: string): Promise<void> {
  await withDbClient((client) =>
    client.query('DELETE FROM "order" WHERE "orderToken" = $1', [orderToken]),
  );
}
