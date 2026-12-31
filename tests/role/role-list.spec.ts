// S-16 権限一覧の画面のテスト（画面設計 19章、詳細設計 role/S-16_権限一覧.md、テスト方針 5章）。
// S-16 はPCだけの画面（画面一覧 7章）なので、メニューと狭い画面のテスト以外は、PCの大きさだけで動かす（common.md 11.7）。
// 期待する権限項目の名前と並びは、データ設計 5.3 の表から。人数・件数を決めて確かめるテストは、返事（H-01）を差し替える
// （テスト用のデータベースの中身は、ほかのテストで変わることがあるため）。
import { expect, test, type Page } from '@playwright/test';
import { loginAs } from '../support/login';

/** データ設計 5.3 の権限項目の名前（並び順のとおり） */
const ALL_PERMISSION_NAMES = [
  '備品一覧を見る',
  '備品を登録する',
  '備品を編集する',
  '備品を削除する',
  '種別を管理する',
  '備品を借りる・返す（自分）',
  '貸出・返却を管理する',
  '貸出履歴を見る',
  '最終確認日を更新する（自分）',
  '最終確認日を更新する（すべて）',
  '最終確認日をCSVで一括更新する',
  '催促履歴を見る',
  'ユーザを見る',
  'ユーザを登録する',
  'ユーザを編集する',
  'ユーザを削除する',
  '権限を見る',
  '権限を管理する',
];

/** 一般社員の権限項目（データ設計 5.3 の○） */
const IPPAN_PERMISSION_NAMES = ['備品を借りる・返す（自分）', '最終確認日を更新する（自分）'];

const FORBIDDEN = 'このページを見る権限がありません。';
const NOT_FOUND = 'ページが見つかりません。';
const SYSTEM_ERROR = '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。';

type Role = { id: number; name: string; permissions: { code: string; name: string }[]; userCount: number };

/** H-01 の返事を差し替えるときの権限1件 */
function role(id: number, name: string, permissionNames: string[], userCount: number): Role {
  return { id, name, permissions: permissionNames.map((n, i) => ({ code: `CODE_${i}`, name: n })), userCount };
}

const isRolesApi = (url: URL) => url.pathname === '/api/roles';

/** H-01 の返事を差し替える（画面を開く前に呼ぶ） */
async function mockRoles(page: Page, roles: Role[]) {
  await page.route(isRolesApi, (route) => route.fulfill({ json: { status: 200, message: '', data: roles, errors: null } }));
}

/** H-01 を失敗させる */
async function failRoles(page: Page, status: number) {
  await page.route(isRolesApi, (route) =>
    route.fulfill({ status, json: { status, message: 'サーバーの中の詳しい文', data: null, errors: null } }),
  );
}

/** 権限項目を外した状態にする（画面を開く前に呼ぶ。A-03 の返事を差し替える） */
async function withoutPermissions(page: Page, removed: string[]) {
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.permissions = (json.data.permissions as string[]).filter((p) => !removed.includes(p));
    await route.fulfill({ response, json });
  });
}

/** H-01 を呼んだ回数を数える */
function countRolesRequests(page: Page) {
  const counter = { count: 0 };
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/roles') {
      counter.count += 1;
    }
  });
  return counter;
}

/** 画面全体が横にはみ出している幅（はみ出していなければ 0。innerWidth は、はみ出ると一緒に広がるので使わない） */
const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 表の入れ物（表だけを横にスクロールさせる部品） */
const tableBox = (page: Page) => page.getByTestId('role-table').locator('xpath=..');

const rows = (page: Page) => page.getByTestId('role-row');
const headers = (page: Page) => page.getByTestId('role-table').getByRole('columnheader');
const addButton = (page: Page) => page.getByRole('button', { name: '＋ 新規登録', exact: true });
const editButtons = (page: Page) => page.getByRole('button', { name: '編集', exact: true });

test.describe('S-16 権限一覧（PC）', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'PCだけの画面（画面一覧 7章）');
    await loginAs(page, 'soumu');
  });

  test('本物の Server につないで、権限の名前・含んでいる権限項目・人数・操作が、IDの順に出る', async ({ page }) => {
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/roles');
    await page.goto('/roles');
    const body = await (await response).json();
    const data = body.data as Role[];

    await expect(page.getByRole('heading', { name: '権限一覧', level: 1 })).toBeVisible();
    await expect(headers(page)).toHaveText(['権限の名前', '含んでいる権限項目', '割り当てている人数', '操作']);
    await expect(rows(page)).toHaveCount(data.length);

    const soumu = rows(page).nth(0).getByRole('cell');
    await expect(soumu.nth(0)).toHaveText('総務');
    await expect(soumu.nth(1)).toHaveText(ALL_PERMISSION_NAMES.join('、'));
    await expect(soumu.nth(2)).toHaveText(String(data[0].userCount));
    const ippan = rows(page).nth(1).getByRole('cell');
    await expect(ippan.nth(0)).toHaveText('一般社員');
    await expect(ippan.nth(1)).toHaveText(IPPAN_PERMISSION_NAMES.join('、'));
    await expect(ippan.nth(2)).toHaveText(String(data[1].userCount));

    await expect(addButton(page)).toBeVisible();
    await expect(editButtons(page)).toHaveCount(data.length);
  });

  test('人数は数だけを出し（0人は「0」）、サーバーが返した順のまま並べる', async ({ page }) => {
    await mockRoles(page, [
      role(3, 'うしろの名前', ['権限を見る'], 0),
      role(1, 'あとのID', ['権限を管理する', '権限を見る'], 25),
      role(2, '権限項目なし', [], 1),
    ]);
    await page.goto('/roles');
    await expect(rows(page)).toHaveCount(3);
    const expected = [
      ['うしろの名前', '権限を見る', '0'],
      ['あとのID', '権限を管理する、権限を見る', '25'],
      ['権限項目なし', '', '1'],
    ];
    for (const [i, texts] of expected.entries()) {
      for (const [j, text] of texts.entries()) {
        await expect(rows(page).nth(i).getByRole('cell').nth(j)).toHaveText(text);
      }
    }
  });

  test('含んでいる権限項目が長いときは、省かずに折り返して全部出し、画面全体は横にスクロールしない', async ({ page }) => {
    await mockRoles(page, [role(1, '総務', ALL_PERMISSION_NAMES, 2)]);
    await page.goto('/roles');
    const cell = rows(page).nth(0).getByRole('cell').nth(1);
    await expect(cell).toHaveText(ALL_PERMISSION_NAMES.join('、'));
    // 2行以上に折り返している
    const lines = await cell.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    });
    expect(lines).toBeGreaterThan(1);
    // 「…」で切っていない（欄の中のどの要素も、中身が幅からはみ出していない）
    expect(await cell.evaluate((el) => [el, ...el.querySelectorAll('*')].every((e) => e.scrollWidth <= e.clientWidth))).toBe(true);
    // PC の幅では、表も画面全体も横にスクロールしない
    expect(await tableBox(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('権限が0件のときは、列の見出しだけの表を出し、文は出さない', async ({ page }) => {
    await mockRoles(page, []);
    await page.goto('/roles');
    await expect(headers(page)).toHaveText(['権限の名前', '含んでいる権限項目', '割り当てている人数', '操作']);
    await expect(rows(page)).toHaveCount(0);
    // 見出し・ボタン・列の見出しのほかに、文がない
    await expect(page.getByRole('main')).toHaveText('権限一覧＋ 新規登録権限の名前含んでいる権限項目割り当てている人数操作', {
      useInnerText: false,
    });
  });

  test('読み込んでいる間は、見出しと読み込み中の印を出す', async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(isRolesApi, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto('/roles');
    await expect(page.getByRole('heading', { name: '権限一覧' })).toBeVisible();
    await expect(page.getByTestId('role-loading')).toBeVisible();
    await expect(page.getByTestId('role-table')).toHaveCount(0);
    release();
    await expect(page.getByTestId('role-table')).toBeVisible();
    await expect(page.getByTestId('role-loading')).toHaveCount(0);
  });

  test('「＋ 新規登録」を押すと /roles/new に移り、戻ると一覧を読み直す', async ({ page }) => {
    const requests = countRolesRequests(page);
    await page.goto('/roles');
    await expect(rows(page).first()).toBeVisible();
    await addButton(page).click();
    await expect(page).toHaveURL('/roles/new');
    const before = requests.count;
    await page.goBack();
    await expect(page).toHaveURL('/roles');
    await expect(rows(page).first()).toBeVisible();
    expect(requests.count).toBeGreaterThan(before);
  });

  test('「編集」を押すと、その行の権限の /roles/{id}/edit に移り、戻ると一覧を読み直す', async ({ page }) => {
    await mockRoles(page, [role(7, '営業', ['権限を見る'], 3), role(12, '経理', ['権限を見る'], 4)]);
    const requests = countRolesRequests(page);
    await page.goto('/roles');
    await rows(page).filter({ hasText: '経理' }).getByRole('button', { name: '編集' }).click();
    await expect(page).toHaveURL('/roles/12/edit');
    const before = requests.count;
    await page.goBack();
    await expect(page).toHaveURL('/roles');
    await expect(rows(page)).toHaveCount(2);
    expect(requests.count).toBeGreaterThan(before);
  });

  test('「権限を管理する」がない人には、「＋ 新規登録」と「操作」の列を出さない', async ({ page }) => {
    await withoutPermissions(page, ['PERMISSION_MANAGE']);
    await page.goto('/roles');
    await expect(headers(page)).toHaveText(['権限の名前', '含んでいる権限項目', '割り当てている人数']);
    await expect(rows(page).first().getByRole('cell')).toHaveCount(3);
    await expect(addButton(page)).toHaveCount(0);
    await expect(editButtons(page)).toHaveCount(0);
  });

  for (const { status, text } of [
    { status: 403, text: FORBIDDEN },
    { status: 404, text: NOT_FOUND },
    { status: 500, text: SYSTEM_ERROR },
    { status: 503, text: SYSTEM_ERROR },
  ]) {
    test(`読み込みが ${status} で失敗すると、S-19 の文と「最初の画面へ」を出す`, async ({ page }) => {
      await failRoles(page, status);
      await page.goto('/roles');
      await expect(page.getByTestId('error-page')).toHaveText(text);
      await expect(page.getByRole('link', { name: '最初の画面へ' })).toBeVisible();
      await expect(page.getByTestId('role-table')).toHaveCount(0);
      await expect(page.getByText('サーバーの中の詳しい文')).toHaveCount(0);
    });
  }

  test('つながらないときは、S-19（システムの不具合）の文を出す', async ({ page }) => {
    await page.route(isRolesApi, (route) => route.abort());
    await page.goto('/roles');
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
  });

  test('読み込みが 401 なら、ログイン画面に移る', async ({ page }) => {
    await failRoles(page, 401);
    await page.goto('/roles');
    await expect(page).toHaveURL(/\/login\?redirect=%2Froles/);
  });
});

test.describe('S-16 権限一覧：権限とメニュー', () => {
  test('「権限を見る」を持つ人のメニューで、「権限一覧」が「種別管理」の後ろに出て、押すと開く', async ({ page }, testInfo) => {
    await loginAs(page, 'soumu');
    if (testInfo.project.name === 'smartphone') {
      await page.getByRole('button', { name: 'メニュー' }).click();
      const names = await page.getByRole('menuitem').allInnerTexts();
      expect(names.indexOf('種別管理')).toBeGreaterThanOrEqual(0);
      expect(names.indexOf('権限一覧')).toBeGreaterThan(names.indexOf('種別管理'));
      await page.getByRole('menuitem', { name: '権限一覧' }).click();
    } else {
      const links = page.getByTestId('header-menu').getByRole('link');
      await expect(links.filter({ hasText: '権限一覧' })).toBeVisible();
      const names = await links.allInnerTexts();
      expect(names.indexOf('種別管理')).toBeGreaterThanOrEqual(0);
      expect(names.indexOf('権限一覧')).toBeGreaterThan(names.indexOf('種別管理'));
      await links.filter({ hasText: '権限一覧' }).click();
    }
    await expect(page).toHaveURL('/roles');
    await expect(page.getByRole('heading', { name: '権限一覧' })).toBeVisible();
  });

  test('「権限を見る」がない人には、メニューに出ず、開くと権限がない文が出て、一覧を読まない', async ({ page }, testInfo) => {
    await loginAs(page, 'ippan');
    if (testInfo.project.name === 'smartphone') {
      await page.getByRole('button', { name: 'メニュー' }).click();
      await expect(page.getByRole('menuitem', { name: '自分の備品' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: '権限一覧' })).toHaveCount(0);
      await page.keyboard.press('Escape');
    } else {
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '自分の備品' })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: '権限一覧' })).toHaveCount(0);

    const requests = countRolesRequests(page);
    await page.goto('/roles');
    await expect(page.getByTestId('error-page')).toHaveText(FORBIDDEN);
    await expect(page.getByTestId('role-table')).toHaveCount(0);
    expect(requests.count).toBe(0);
    await page.getByRole('link', { name: '最初の画面へ' }).click();
    await expect(page).toHaveURL('/my-equipment');
  });

  test('USER_VIEW を持っていても「権限を見る」がなければ、メニューに出ず、開くと権限がない文が出て、一覧を読まない', async ({
    page,
  }, testInfo) => {
    await loginAs(page, 'soumu');
    await withoutPermissions(page, ['PERMISSION_VIEW']);
    const requests = countRolesRequests(page);
    await page.goto('/roles');
    await expect(page.getByTestId('error-page')).toHaveText(FORBIDDEN);
    await expect(page.getByTestId('role-table')).toHaveCount(0);
    expect(requests.count).toBe(0);
    if (testInfo.project.name === 'smartphone') {
      await page.getByRole('button', { name: 'メニュー' }).click();
      await expect(page.getByRole('menuitem', { name: '種別管理' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: '権限一覧' })).toHaveCount(0);
    } else {
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '種別管理' })).toBeVisible();
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '権限一覧' })).toHaveCount(0);
    }
  });

  test('ログインしていないと、ログイン画面に移る', async ({ page }) => {
    await page.goto('/roles');
    await expect(page).toHaveURL('/login?redirect=%2Froles');
    await expect(page.getByRole('button', { name: 'ログイン', exact: true })).toBeVisible();
  });

  test('狭い画面（スマートフォン）でも、画面全体は横にスクロールせず、表だけを横にスクロールできる', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'smartphone', 'スマートフォンの大きさで確かめる');
    await loginAs(page, 'soumu');
    await mockRoles(page, [role(1, '総務', ALL_PERMISSION_NAMES, 2)]);
    await page.goto('/roles');
    await expect(rows(page)).toHaveCount(1);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    const box = tableBox(page);
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
    await expect(box).toHaveCSS('overflow-x', 'auto');
  });
});
