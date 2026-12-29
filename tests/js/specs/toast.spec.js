// Toast 24h localStorage retention, unread badge on #toast-history-btn, Clear & individual dismiss in #toast-history-panel.
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

test('persists toast history in localStorage across reload, tracks unread count, and marks seen on panel open', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('toast.html', testInfo));
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();

  const btn = page.locator('#toast-history-btn');
  const badge = btn.locator('[data-toast-unread-badge]');
  await expect(badge).toBeHidden();
  await expect(btn).toHaveAttribute('data-toast-unread-count', '0');

  await page.evaluate(() => {
    window.toast.success('Saved item', 0);
    window.toast.error('Sync failed', 0);
  });

  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('2');
  await expect(badge).toHaveClass(/bg-accent/);
  await expect(badge).toHaveClass(/text-accent-ink/);
  await expect(btn).toHaveAttribute('data-toast-unread-count', '2');

  // Persisted in localStorage with epoch-ms ts, survives reload.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('cm.toast.history.v1')));
  expect(stored).toHaveLength(2);
  expect(stored[0].message).toBe('Sync failed');
  expect(typeof stored[0].ts).toBe('number');
  expect(stored[1].message).toBe('Saved item');

  await page.reload();
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('2');

  // Opening the history panel marks all items seen and hides the badge.
  await btn.click();
  const panel = page.locator('#toast-history-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-toast-history-item]')).toHaveCount(2);
  await expect(badge).toBeHidden();
  await expect(btn).toHaveAttribute('data-toast-unread-count', '0');

  // Esc closes via keymap.pushLayer.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // Reloading keeps the badge hidden because lastSeenAt persisted in localStorage.
  await page.reload();
  await expect(badge).toBeHidden();

  // A new toast after lastSeenAt increments unread count to 1.
  await page.evaluate(() => window.toast.info('Fresh update', 0));
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('1');
});

test('prunes entries older than 24h TTL and honours window.toast.retentionMs and data-toast-retention-hours', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('toast.html', testInfo));
  const now = Date.now();
  await page.evaluate((tsNow) => {
    localStorage.clear();
    const hour = 60 * 60 * 1000;
    localStorage.setItem('cm.toast.history.v1', JSON.stringify([
      { id: 't-new', message: 'Within 1h', type: 'info', ts: tsNow - 30 * 60 * 1000 },
      { id: 't-12h', message: '12 hours old', type: 'info', ts: tsNow - 12 * hour },
      { id: 't-25h', message: 'Expired 25h ago', type: 'info', ts: tsNow - 25 * hour }
    ]));
  }, now);

  // Default 24h TTL keeps Within 1h and 12h, prunes 25h.
  await page.reload();
  const kept24h = await page.evaluate(() => window.toast.getHistory().map((e) => e.id));
  expect(kept24h).toEqual(['t-new', 't-12h']);
  await expect(page.locator('#toast-history-btn [data-toast-unread-badge]')).toHaveText('2');

  // data-toast-retention-hours="2" prunes the 12h item on load.
  await page.goto(fixtureUrl('toast.html', testInfo) + '&hours=2');
  const kept2h = await page.evaluate(() => window.toast.getHistory().map((e) => e.id));
  expect(kept2h).toEqual(['t-new']);
  expect(await page.evaluate(() => window.toast.retentionMs)).toBe(2 * 60 * 60 * 1000);

  // Setting window.toast.retentionMs overrides and prunes immediately.
  await page.evaluate(() => { window.toast.retentionMs = 1000; });
  expect(await page.evaluate(() => window.toast.getHistory())).toEqual([]);
  await expect(page.locator('#toast-history-btn [data-toast-unread-badge]')).toBeHidden();
});

test('Clear button empties history, renders 24h empty state, and individual dismiss removes one item', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('toast.html', testInfo));
  await page.evaluate(() => {
    localStorage.clear();
    window.toast.info('First notice', 0);
    window.toast.warning('Second notice', 0);
  });

  await page.locator('#toast-history-btn').click();
  const panel = page.locator('#toast-history-panel');
  await expect(panel.locator('[data-toast-history-item]')).toHaveCount(2);

  // Dismiss individual item without closing panel.
  await panel.locator('[data-toast-history-item]').first().locator('[data-toast-remove]').click();
  await expect(panel.locator('[data-toast-history-item]')).toHaveCount(1);
  await expect(panel).toContainText('First notice');
  await expect(panel).not.toContainText('Second notice');

  // Clear empties history and renders the exact 24h empty state.
  await panel.locator('[data-toast-clear]').click();
  await expect(panel.locator('[data-toast-history-item]')).toHaveCount(0);
  await expect(panel.locator('[data-toast-empty]')).toHaveText('No notifications in the last 24 hours.');
  await expect(panel.locator('[data-toast-clear]')).toBeDisabled();

  // Persisted clear survives reload.
  await page.reload();
  expect(await page.evaluate(() => window.toast.getHistory())).toEqual([]);
  await expect(page.locator('#toast-history-btn [data-toast-unread-badge]')).toBeHidden();
});

test('updates an existing [data-toast-unread-badge] child without injecting a second badge', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('toast.html', testInfo) + '&customBadge=1');
  const badges = page.locator('#toast-history-btn [data-toast-unread-badge]');
  await expect(badges).toHaveCount(1);
  await expect(badges).toHaveClass(/custom-badge/);
  await expect(badges).not.toHaveClass(/\bhidden\b/);
  await expect(badges).toBeHidden();

  await page.evaluate(() => {
    localStorage.clear();
    window.toast.success('Custom badge test', 0);
  });
  await expect(badges).toHaveCount(1);
  await expect(badges).not.toHaveClass(/\bhidden\b/);
  await expect(badges).toBeVisible();
  await expect(badges).toHaveText('1');
});

for (const cssOrder of ['flex-first', 'hidden-first']) {
  test(`fallback unread badge uses hidden attribute only regardless of utility order (${cssOrder})`, async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('toast.html', testInfo) + `&cssOrder=${cssOrder}`);
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.reload();

    const badge = page.locator('#toast-history-btn [data-toast-unread-badge]');
    await expect(badge).toHaveAttribute('hidden', '');
    await expect(badge).not.toHaveClass(/\bhidden\b/);
    await expect(badge).toBeHidden();

    await page.evaluate(() => window.toast.info('Unread notice', 0));
    await expect(badge).not.toHaveAttribute('hidden', '');
    await expect(badge).not.toHaveClass(/\bhidden\b/);
    await expect(badge).toBeVisible();
    await expect(badge).toHaveCSS('display', 'inline-flex');
    await expect(badge).toHaveText('1');

    await page.evaluate(() => window.toast.markAllSeen());
    await expect(badge).toHaveAttribute('hidden', '');
    await expect(badge).not.toHaveClass(/\bhidden\b/);
    await expect(badge).toBeHidden();
  });
}
