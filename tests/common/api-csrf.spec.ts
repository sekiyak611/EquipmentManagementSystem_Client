// APIの呼び出し：合言葉（XSRF-TOKEN）の取り合い（障害 ZPOP-443。詳細設計 common.md 11.3 の2）
// 新しいブラウザ（クッキーなし）で、最初の API が同時に出ると、Server がそれぞれに別の合言葉をクッキーで渡し、
// 後から来た応答がクッキーを上書きして、POST が 403 になることがあった。
// 合言葉がまだないときは、どの API の呼び出しも（GET も）、合言葉の取得（GET /api/health）が終わるまで待つ。
import { expect, test, type BrowserContext, type Request } from '@playwright/test';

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

// ここから下は、単体テスト（ZPOP-446）で足した。期待する結果は、詳細設計 common.md 11.3 の2 と API設計 2.2 から決めた。

/** 今のクッキー XSRF-TOKEN の値（画面が見出しに入れる形に、%xx を戻したもの）。なければ undefined */
async function xsrfCookie(context: BrowserContext): Promise<string | undefined> {
  const found = (await context.cookies()).find((c) => c.name === 'XSRF-TOKEN');
  return found ? decodeURIComponent(found.value) : undefined;
}

const UNUSABLE_LINK = 'このリンクは使えません。有効期限が切れたか、すでに使われています。';

test('合言葉がまだないとき、同時に出た API（ログイン確認の GET とリンク確認の POST）のための合言葉の取得（/api/health）は、1回だけ出る', async ({ page, context }) => {
  expect(await xsrfCookie(context)).toBeUndefined();

  let healthCount = 0;
  // 合言葉の取得を少し遅らせて、2つの呼び出しが、同時に取得を待つ形にする
  await page.route('**/api/health', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/health') {
      healthCount += 1;
    }
  });

  await page.goto('/password-set?token=not-a-real-token');
  await expect(page.getByText(UNUSABLE_LINK)).toBeVisible();
  expect(healthCount).toBe(1);
});

test('合言葉がまだないところから、POST に付けた合言葉（X-XSRF-TOKEN）が、クッキーの合言葉と同じで、403 にならない', async ({ page, context }) => {
  expect(await xsrfCookie(context)).toBeUndefined();

  const verifyRequest = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/api/auth/password-tokens/verify' && request.method() === 'POST',
  );
  const verifyResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/auth/password-tokens/verify',
  );

  await page.goto('/password-set?token=not-a-real-token');
  const header = (await verifyRequest).headers()['x-xsrf-token'];
  // 使えないリンクなので 400。合言葉が食い違えば 403 になる
  expect((await verifyResponse).status()).toBe(400);
  await expect(page.getByText(UNUSABLE_LINK)).toBeVisible();

  expect(header).toBeTruthy();
  // 画面を開いたときのほかの呼び出し（ログイン確認）の応答で、クッキーが上書きされていない
  expect(await xsrfCookie(context)).toBe(header);
});

test('合言葉がすでにあるときは、合言葉の取得（/api/health）を呼ばずに、そのクッキーの合言葉を付けて POST を送る', async ({ page, context }) => {
  await page.goto('/_dev/components');
  // 画面を開いたときのログイン確認（A-03）の前に、合言葉の取得（/api/health）で受け取る
  await expect.poll(() => xsrfCookie(context)).toBeDefined();
  const token = await xsrfCookie(context);

  const healthCalls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/health') {
      healthCalls.push(request.method());
    }
  });
  const loginRequest = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/auth/login');

  await page.getByRole('button', { name: 'POSTを送る' }).click();
  // 合言葉が通れば A-01（ログイン）の入力チェックまで進み、空の値なので 400 になる
  await expect(page.getByTestId('api-result')).toHaveText('エラー 400');
  expect((await loginRequest).headers()['x-xsrf-token']).toBe(token);
  expect(healthCalls).toEqual([]);
});

test('合言葉の取得がつながらなくても、そこで止まらず、続く本来の呼び出しを出し、つながらないエラー（status 0）になる', async ({ page }) => {
  // サーバーにつながらない（すべての API の呼び出しが失敗する）。画面のソース（/src/common/api/…）は止めないよう、アドレスのパスで選ぶ
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => route.abort('internetdisconnected'),
  );
  // 画面を開いたときの呼び出し（合言葉の取得とログイン確認）が、すべて終わるのを見届ける
  let inFlight = 0;
  let meSent = 0;
  const calls: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) {
      inFlight += 1;
      calls.push(`${request.method()} ${pathname}`);
      if (pathname === '/api/auth/me') {
        meSent += 1;
      }
    }
  });
  const done = (request: Request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      inFlight -= 1;
    }
  };
  page.on('requestfailed', done);
  page.on('requestfinished', done);

  await page.goto('/_dev/components');
  await expect(page.getByRole('button', { name: 'POSTを送る' })).toBeVisible();
  await expect.poll(() => meSent > 0 && inFlight === 0).toBe(true);
  calls.length = 0;

  await page.getByRole('button', { name: 'POSTを送る' }).click();
  await expect(page.getByTestId('api-result')).toHaveText('エラー 0');
  // 先に合言葉の取得を試み、失敗しても、本来の POST を出している
  expect(calls).toEqual(['GET /api/health', 'POST /api/auth/login']);
});

test('新しいブラウザ（クッキーなし）でパスワード設定の画面を5回開いても、どの API も 403 にならない（障害 ZPOP-443 の再発の確認）', async ({ page, context }) => {
  const forbidden: string[] = [];
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/api/') && response.status() === 403) {
      forbidden.push(pathname);
    }
  });

  for (let i = 0; i < 5; i += 1) {
    // 毎回、クッキーを消して、新しいブラウザと同じ状態から開く
    await context.clearCookies();
    await page.goto('/password-set?token=not-a-real-token');
    await expect(page.getByText(UNUSABLE_LINK)).toBeVisible();
  }
  expect(forbidden).toEqual([]);
});
