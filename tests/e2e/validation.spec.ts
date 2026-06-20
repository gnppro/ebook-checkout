import { expect, test } from '@playwright/test';
import {
  SEEDED_EBOOK_SLUG,
  STRIPE_CARDS,
  VALID_STORY_VARIABLES,
  createExpiredOrder,
  deleteOrder,
  fillStripeCard,
  uniqueEmail,
  waitForOrderReady,
} from './helpers';

test.describe('checkout validation & error handling', () => {
  test('empty required field blocks progression', async ({ page }) => {
    await page.goto(`/checkout?ebook=${SEEDED_EBOOK_SLUG}`);

    // Leave the required protagonist name empty and try to continue.
    await page.getByRole('button', { name: /Continue to Review/i }).click();

    // An inline validation error must appear and the step must not advance.
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Review your order/i }),
    ).toHaveCount(0);
  });

  test('invalid email blocks payment', async ({ page }) => {
    await page.goto(`/checkout?ebook=${SEEDED_EBOOK_SLUG}`);

    await page
      .locator('#story-protagonistName')
      .fill(VALID_STORY_VARIABLES.protagonistName);
    await page.getByRole('button', { name: /Continue to Review/i }).click();

    await page.locator('#buyer-email').fill('not-an-email');
    await page.getByRole('button', { name: /Proceed to Payment/i }).click();

    await expect(
      page.getByText(/valid email address/i),
    ).toBeVisible();
  });

  test('declined card shows error, then retry succeeds', async ({ page }) => {
    await page.goto(`/checkout?ebook=${SEEDED_EBOOK_SLUG}`);

    await page
      .locator('#story-protagonistName')
      .fill(VALID_STORY_VARIABLES.protagonistName);
    await page.getByRole('button', { name: /Continue to Review/i }).click();

    await page.locator('#buyer-email').fill(uniqueEmail());
    await page.getByRole('button', { name: /Proceed to Payment/i }).click();

    await expect(
      page.getByRole('heading', { name: /^Payment$/i }),
    ).toBeVisible();

    // First attempt: declined card -> inline error, stay on payment step.
    await fillStripeCard(page, STRIPE_CARDS.declined);
    await page.getByRole('button', { name: /Pay\b/i }).click();

    await expect(page.getByText(/Payment failed/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(page).not.toHaveURL(/\/order\//);

    // Retry with a valid card -> success and redirect to order tracking.
    await fillStripeCard(page, STRIPE_CARDS.success);
    await page.getByRole('button', { name: /Pay\b/i }).click();

    await expect(page).toHaveURL(/\/order\/[^/]+$/, { timeout: 30_000 });
    await waitForOrderReady(page);
  });

  test('expired download link shows an unavailable message', async ({
    page,
  }) => {
    // The API's isExpired() guard returns 404 for an order past its expiry,
    // and the OrderTracker renders a "no longer available" notice for 404s.
    const orderToken = await createExpiredOrder();
    try {
      await page.goto(`/order/${orderToken}`);

      await expect(
        page.getByText(/no longer available|not found|expired/i),
      ).toBeVisible();

      // The download button must never render for an expired order.
      await expect(
        page.getByRole('button', { name: /Download My eBook/i }),
      ).toHaveCount(0);
    } finally {
      await deleteOrder(orderToken);
    }
  });
});
