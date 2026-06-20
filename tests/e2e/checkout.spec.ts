import { expect, test } from '@playwright/test';
import {
  SEEDED_EBOOK_SLUG,
  STRIPE_CARDS,
  VALID_STORY_VARIABLES,
  fillStripeCard,
  uniqueEmail,
  waitForOrderReady,
} from './helpers';

/**
 * Happy path: customize → pay → download.
 *
 * Requires the full stack running (API + web + Postgres + Redis + Stripe test
 * keys + S3 + PDF worker). See playwright.config.ts for the run instructions.
 */
test('happy path: customize → pay → download', async ({ page }) => {
  await page.goto(`/checkout?ebook=${SEEDED_EBOOK_SLUG}`);

  // --- Step 1: Personalize -------------------------------------------------
  await expect(
    page.getByRole('heading', { name: /Personalize/i }),
  ).toBeVisible();

  await page
    .locator('#story-protagonistName')
    .fill(VALID_STORY_VARIABLES.protagonistName);
  await page.locator('#story-city').fill(VALID_STORY_VARIABLES.city);
  await page.locator('#story-petName').fill(VALID_STORY_VARIABLES.petName);

  // Live preview should reflect the typed protagonist name.
  await expect(
    page
      .getByTestId('story-preview')
      .first()
      .getByText(VALID_STORY_VARIABLES.protagonistName),
  ).toBeVisible();

  await page.getByRole('button', { name: /Continue to Review/i }).click();

  // --- Step 2: Review + email ---------------------------------------------
  await expect(
    page.getByRole('heading', { name: /Review your order/i }),
  ).toBeVisible();

  await page.locator('#buyer-email').fill(uniqueEmail());
  await page.getByRole('button', { name: /Proceed to Payment/i }).click();

  // --- Step 3: Payment -----------------------------------------------------
  await expect(
    page.getByRole('heading', { name: /^Payment$/i }),
  ).toBeVisible();

  await fillStripeCard(page, STRIPE_CARDS.success);
  await page.getByRole('button', { name: /Pay\b/i }).click();

  // --- Order tracking: poll until PDF ready -------------------------------
  await expect(page).toHaveURL(/\/order\/[^/]+$/, { timeout: 30_000 });
  await waitForOrderReady(page);

  // --- Download ------------------------------------------------------------
  const downloadButton = page.getByRole('button', {
    name: /Download My eBook/i,
  });
  await expect(downloadButton).toBeEnabled();

  // The button opens the signed URL in a new tab; assert the navigation/
  // download is triggered rather than depending on S3 reachability.
  const popupPromise = page.waitForEvent('popup');
  await downloadButton.click();
  const popup = await popupPromise;
  expect(popup.url()).toMatch(/^https?:\/\//);
});
