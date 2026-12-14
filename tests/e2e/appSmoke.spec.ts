import { expect, test } from '@playwright/test';

test.describe('LifeNest AI browser E2E smoke tests', () => {
  test('renders landing page in approved warm-white theme with zero console or network errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.method()} ${req.url()}`);
    });

    await page.goto('/');

    await expect(
      page.getByRole('heading', {
        name: /Your family's health records and medicine schedules/i,
      })
    ).toBeVisible();

    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(248, 250, 247)'); // #F8FAF7 Warm White

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test('renders cleanly on mobile viewport without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('redirects unauthenticated /dashboard requests to /login and handles 404 routes', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /Sign in to LifeNest AI/i })).toBeVisible();

    await page.goto('/register');
    await expect(
      page.getByRole('heading', { name: /Create your LifeNest AI account/i })
    ).toBeVisible();

    await page.goto('/non-existent-route');
    await expect(page.getByRole('heading', { name: /Page not found/i })).toBeVisible();
  });
});
