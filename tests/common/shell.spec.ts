// 全画面の枠とヘッダー（画面設計 1.1、詳細設計 common.md 11.4・11.7）
import { expect, test } from '@playwright/test';
import { loginAs } from '../support/login';

test('ヘッダーに「備品管理」が出て、押すとトップに戻る', async ({ page }) => {
  // トップはログインが要る画面なので、先にログインする（ZPOP-103）
  await loginAs(page, 'soumu');
  await page.goto('/no-such-page');
  const title = page.getByRole('banner').getByRole('link', { name: '備品管理' });
  await expect(title).toBeVisible();
  await title.click();
  // 総務の最初の画面は備品一覧（/ を開くと /equipment に移る）
  await expect(page).toHaveURL('/equipment');
  await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
});

test('横にスクロールしなくても使える', async ({ page }) => {
  await page.goto('/_dev/components');
  await expect(page.getByText('共通部品の見本（開発とテストだけ）')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
