// APIの呼び出し（API設計 2章、詳細設計 common.md 11.3・11.7）
import { expect, test } from '@playwright/test';
import { loginAs } from '../support/login';

test.beforeEach(async ({ page }) => {
  await page.goto('/_dev/components');
});

test('画面からAPIを呼び、返ってきた data を読める', async ({ page }) => {
  await page.getByRole('button', { name: 'GETを送る' }).click();
  await expect(page.getByTestId('api-result')).toHaveText('state=UP');
});

test('POST に CSRF の合言葉が付く（クッキーがないところからでも 403 にならない）', async ({ page, context }) => {
  // まだ合言葉のクッキーがない
  expect((await context.cookies()).find((c) => c.name === 'XSRF-TOKEN')).toBeUndefined();
  await page.getByRole('button', { name: 'POSTを送る' }).click();
  // 合言葉が通らなければ 403 になる。通れば A-01（ログイン）の入力チェックまで進み、空の値なので 400 になる
  await expect(page.getByTestId('api-result')).toHaveText('エラー 400');
  expect((await context.cookies()).find((c) => c.name === 'XSRF-TOKEN')).toBeDefined();
});

test('ログインが必要なAPIで 401 が返ると、ログイン画面（/login?redirect=…）に移る', async ({ page }) => {
  await page.getByRole('button', { name: 'ログインが必要なAPI' }).click();
  await expect(page).toHaveURL('/login?redirect=%2F_dev%2Fcomponents');
});

// ファイルを受け取る apiDownload（詳細設計 common.md 11.3「ファイルを受け取る」）
const TEMPLATE_API = '**/api/confirmation-csv/template';
/** サーバーの答えが読めないときの文（API設計 2.4 の 500 と同じ） */
const UNREADABLE = '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。';

test('ファイルを受け取り、サーバーが決めた日本語のファイル名と、BOM を含む中身が読める', async ({ page }) => {
  await loginAs(page, 'soumu');
  await page.goto('/_dev/components');
  await page.getByRole('button', { name: 'ファイルを受け取る' }).click();
  await expect(page.getByTestId('api-result')).toHaveText(/^ファイル=確認用テンプレート_\d{8}\.csv 先頭=ef bb bf$/);
});

test('ファイル名は filename* がなければ filename、どちらもなければ download にする', async ({ page }) => {
  let disposition: string | undefined = 'attachment; filename="sample.csv"';
  await page.route(TEMPLATE_API, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/csv',
      headers: disposition ? { 'Content-Disposition': disposition } : {},
      body: 'abc',
    }),
  );
  const button = page.getByRole('button', { name: 'ファイルを受け取る' });

  await button.click();
  await expect(page.getByTestId('api-result')).toHaveText('ファイル=sample.csv 先頭=61 62 63');

  disposition = undefined;
  await button.click();
  await expect(page.getByTestId('api-result')).toHaveText('ファイル=download 先頭=61 62 63');
});

test('ファイルの受け取りで 401 が返ると、ログイン画面に移る', async ({ page }) => {
  await page.getByRole('button', { name: 'ファイルを受け取る' }).click();
  await expect(page).toHaveURL('/login?redirect=%2F_dev%2Fcomponents');
});

test('ファイルの受け取りの失敗は、status が分かるエラーになる（JSON・JSON でない・つながらない）', async ({ page }) => {
  let answer: 'json' | 'html' | 'disconnected' = 'json';
  await page.route(TEMPLATE_API, (route) => {
    if (answer === 'disconnected') {
      return route.abort();
    }
    return route.fulfill(
      answer === 'json'
        ? { status: 403, json: { status: 403, message: 'この操作を行う権限がありません。', data: null, errors: null } }
        : { status: 502, contentType: 'text/html', body: '<html></html>' },
    );
  });
  const button = page.getByRole('button', { name: 'ファイルを受け取る' });

  await button.click();
  // サーバーの文（画面の赤の帯に出す文）まで読めている
  await expect(page.getByTestId('api-result')).toHaveText('エラー 403 この操作を行う権限がありません。');

  answer = 'html';
  await button.click();
  await expect(page.getByTestId('api-result')).toHaveText(`エラー 502 ${UNREADABLE}`);

  answer = 'disconnected';
  await button.click();
  await expect(page.getByTestId('api-result')).toHaveText(`エラー 0 ${UNREADABLE}`);
});
