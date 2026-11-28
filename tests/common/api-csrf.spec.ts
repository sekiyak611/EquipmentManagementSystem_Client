// APIの呼び出し：合言葉（XSRF-TOKEN）の取り合い（障害 ZPOP-443。詳細設計 common.md 11.3 の2）
// 新しいブラウザ（クッキーなし）で、最初の API が同時に出ると、Server がそれぞれに別の合言葉をクッキーで渡し、
// 後から来た応答がクッキーを上書きして、POST が 403 になることがあった。
// 合言葉がまだないときは、どの API の呼び出しも（GET も）、合言葉の取得（GET /api/health）が終わるまで待つ。
import { expect, test } from '@playwright/test';

test('合言葉がまだないとき、最初の API は、合言葉の取得（/api/health）が終わるまで出ない（GET も）', async ({ page, context }) => {
  expect((await context.cookies()).find((c) => c.name === 'XSRF-TOKEN')).toBeUndefined();

  let healthDone = false;
  const early: string[] = [];
  // 合言葉の取得を少し遅らせて、そのあいだに出てしまう API があれば、見つかるようにする
  await page.route('**/api/health', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    healthDone = true;
    await route.continue();
  });
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/') && pathname !== '/api/health' && !healthDone) {
      early.push(pathname);
    }
  });

  // パスワード設定（S-03）：開くと、ログイン確認（GET /api/auth/me）と、リンクの確認（POST）が出る
  await page.goto('/password-set?token=not-a-real-token');
  // 使えないリンクの表示（400）。合言葉の食い違いなら 403 になり、この表示は出ない
  await expect(page.getByText('このリンクは使えません。有効期限が切れたか、すでに使われています。')).toBeVisible();
  expect(early).toEqual([]);
  expect((await context.cookies()).find((c) => c.name === 'XSRF-TOKEN')).toBeDefined();
});
