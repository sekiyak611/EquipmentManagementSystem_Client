// S-17 権限登録・編集の画面のテスト（画面設計 20章、詳細設計 role/S-17_権限登録・編集.md、テスト方針 5章）。
// S-17 はPCだけの画面（画面一覧 7章）なので、狭い画面のテスト以外は、PCの大きさだけで動かす（common.md 11.7）。
// 最初の権限（総務＝ID 1、一般社員＝ID 2）は変えない。テストで作る権限は名前を「UT17_」で始め、各テストのあとで消す。
import { expect, test, type Page, type Route } from '@playwright/test';
import { loginAs } from '../support/login';

/** 区分と、その中の権限項目の名前（データ設計 5.3 の並び順のとおり） */
const GROUPS = [
  { group: '備品', names: ['備品一覧を見る', '備品を登録する', '備品を編集する', '備品を削除する', '種別を管理する'] },
  { group: '貸出', names: ['備品を借りる・返す（自分）', '貸出・返却を管理する', '貸出履歴を見る'] },
  {
    group: '確認',
    names: ['最終確認日を更新する（自分）', '最終確認日を更新する（すべて）', '最終確認日をCSVで一括更新する', '催促履歴を見る'],
  },
  {
    group: 'ユーザ・権限',
    names: ['ユーザを見る', 'ユーザを登録する', 'ユーザを編集する', 'ユーザを削除する', '権限を見る', '権限を管理する'],
  },
];
const ALL_PERMISSION_NAMES = GROUPS.flatMap((g) => g.names);
/** 一般社員の権限項目（データ設計 5.3 の○） */
const IPPAN_PERMISSION_NAMES = ['備品を借りる・返す（自分）', '最終確認日を更新する（自分）'];

const SOUMU_ID = 1;
const IPPAN_ID = 2;
const PREFIX = 'UT17_';

const FORBIDDEN = 'このページを見る権限がありません。';
const NOT_FOUND = 'ページが見つかりません。';
const SYSTEM_ERROR = '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。';
const NAME_REQUIRED = '権限の名前を入力してください';
const NAME_TOO_LONG = '権限の名前は30文字以内で入力してください';
const NAME_USED = 'この名前はすでに使われています';
const PERMISSION_REQUIRED = '権限項目を1つ以上選んでください';
const NO_MANAGER = '権限を管理できる人がいなくなるため保存できません';
const IPPAN_UNDELETABLE = '一般社員の権限は削除できません';
const CONFLICT = 'ほかの人が先にこの権限を更新しました。画面を開き直して、最新の内容を確かめてください。';
const TARGET_NOT_FOUND = '対象が見つかりません。';
const CANCEL_CONFIRM = '入力した内容は保存されません。よろしいですか？';
const INVALID = '入力内容に誤りがあります。';
const BUSY_SERVER = 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。';
/** ダイアログが閉じる動きにかかる時間より長い待ち時間（「閉じないこと」を確かめるときだけ使う） */
const DIALOG_CLOSE_MS = 500;

type RoleRow = { id: number; name: string; userCount: number; permissions: { code: string; name: string }[] };
type RoleDetail = { id: number; name: string; permissionCodes: string[]; version: number };

/** テストの中から、ログイン中の人として API を直接呼ぶ（ほかの人の操作の代わり。画面は通さない） */
async function callApi(page: Page, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, data?: unknown) {
  const token = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? '';
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: method === 'GET' ? {} : { 'X-XSRF-TOKEN': decodeURIComponent(token) },
  });
  return { status: response.status(), json: await response.json() };
}

const listRoles = async (page: Page) => (await callApi(page, 'GET', '/api/roles')).json.data as RoleRow[];
const readRole = async (page: Page, id: number) => (await callApi(page, 'GET', `/api/roles/${id}`)).json.data as RoleDetail;

/** テストの前準備として、権限を API で作る（H-03 は 201） */
async function addRole(page: Page, name: string, permissionCodes: string[] = ['EQUIPMENT_VIEW']): Promise<number> {
  const { status, json } = await callApi(page, 'POST', '/api/roles', { name, permissionCodes });
  expect(status).toBe(201);
  return (json.data as RoleRow).id;
}

/** テストで作った権限を消す（最初の権限は残す） */
async function removeTestRoles(page: Page) {
  for (const role of await listRoles(page)) {
    if (role.name.startsWith(PREFIX)) {
      expect((await callApi(page, 'DELETE', `/api/roles/${role.id}`)).status).toBe(200);
    }
  }
}

const nameField = (page: Page) => page.getByRole('textbox', { name: '権限の名前' });
const checkbox = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
/** 権限項目の欄（名前の入力欄の枠も fieldset なので、チェックがある方に絞る） */
const permissionField = (page: Page) => page.locator('fieldset').filter({ has: page.getByRole('checkbox') });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const bar = (page: Page) => page.getByTestId('message-bar');
const roleRow = (page: Page, name: string) =>
  page.getByTestId('role-row').filter({ has: page.getByRole('cell', { name, exact: true }) });
const errorPage = (page: Page) => page.getByTestId('error-page');

/** チェックしている権限項目の名前（画面の並びのまま） */
async function checkedNames(page: Page): Promise<string[]> {
  const names: string[] = [];
  for (const name of ALL_PERMISSION_NAMES) {
    if (await checkbox(page, name).isChecked()) {
      names.push(name);
    }
  }
  return names;
}

async function openNew(page: Page) {
  await page.goto('/roles/new');
  await expect(nameField(page)).toBeVisible();
}

async function openEdit(page: Page, id: number, name: string) {
  await page.goto(`/roles/${id}/edit`);
  await expect(nameField(page)).toHaveValue(name);
}

/** 呼び出しを数える（method と pathname が合うもの） */
function countRequests(page: Page, method: string, path: string | RegExp) {
  const counter = { count: 0, bodies: [] as unknown[] };
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const matched = typeof path === 'string' ? pathname === path : path.test(pathname);
    if (request.method() === method && matched) {
      counter.count += 1;
      counter.bodies.push(request.postData() ? request.postDataJSON() : null);
    }
  });
  return counter;
}

/** 指定の呼び出しの返事を、release を呼ぶまで止める */
async function holdRequests(page: Page, method: string, path: string) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() === method) {
        await gate;
      }
      await route.continue();
    },
  );
  return () => release();
}

/** 指定の呼び出しの返事を差し替える */
async function replaceResponse(page: Page, method: string, path: string, fulfill: (route: Route) => Promise<void>) {
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() === method) {
        await fulfill(route);
      } else {
        await route.continue();
      }
    },
  );
}

const apiFailure = (status: number, message: string, errors: unknown = null) => (route: Route) =>
  route.fulfill({ status, json: { status, message, data: null, errors } });

/** 権限項目を外した状態にする（A-03 の返事を差し替える） */
async function withoutPermissions(page: Page, removed: string[]) {
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.permissions = (json.data.permissions as string[]).filter((p) => !removed.includes(p));
    await route.fulfill({ response, json });
  });
}

/** テストを PC の大きさに限り、総務でログインして始め、作った権限を消して終える */
function useSoumuOnPc() {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'PCだけの画面（画面一覧 7章）');
    await loginAs(page, 'soumu');
    // 前の実行が途中で止まって残った分を消す
    await removeTestRoles(page);
  });
  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.project.name === 'pc') {
      await removeTestRoles(page);
    }
  });
}

test.describe('S-17 権限登録・編集：表示（PC）', () => {
  useSoumuOnPc();

  test('登録の画面：空の入力欄と、区分ごとの権限項目18個が出て、「削除」は出ない', async ({ page }) => {
    await openNew(page);
    await expect(page.getByRole('heading', { name: '権限登録・編集', level: 1 })).toBeVisible();
    await expect(nameField(page)).toHaveValue('');
    await expect(nameField(page)).toHaveAttribute('required', '');
    // 必須の印「*」
    await expect(page.locator('label', { hasText: '権限の名前' })).toHaveText(/^権限の名前\s*\*$/);
    await expect(permissionField(page).locator('legend')).toHaveText(/^権限項目\s*\*$/);
    await expect(page.getByText('（1つ以上にチェック）')).toHaveCount(0);
    await expect(page.getByRole('checkbox')).toHaveCount(18);
    expect(await checkedNames(page)).toEqual([]);
    // 区分の見出しと、区分ごとの項目の名前・並び
    await expect(permissionField(page).locator('label')).toHaveText(ALL_PERMISSION_NAMES);
    for (const { group, names } of GROUPS) {
      const box = page.getByRole('group', { name: group, exact: true });
      await expect(box.locator('label')).toHaveText(names);
    }
    await expect(button(page, '登録する')).toBeEnabled();
    await expect(button(page, 'キャンセル')).toBeEnabled();
    await expect(button(page, '保存する')).toHaveCount(0);
    await expect(button(page, '削除')).toHaveCount(0);
  });

  test('区分と権限項目は、H-06 が返した順と名前のまま出す（画面では並べ直さない）', async ({ page }) => {
    await replaceResponse(page, 'GET', '/api/permissions', (route) =>
      route.fulfill({
        json: {
          status: 200,
          message: '',
          data: [
            { code: 'PERMISSION_VIEW', name: 'うしろの区分の項目', group: 'ん' },
            { code: 'EQUIPMENT_VIEW', name: 'あとの項目', group: 'あ' },
            { code: 'LOAN_SELF', name: 'まえの項目', group: 'あ' },
          ],
          errors: null,
        },
      }),
    );
    await openNew(page);
    await expect(permissionField(page).locator('label')).toHaveText(['うしろの区分の項目', 'あとの項目', 'まえの項目']);
    await expect(page.getByRole('group', { name: 'ん', exact: true }).locator('label')).toHaveText(['うしろの区分の項目']);
    await expect(page.getByRole('group', { name: 'あ', exact: true }).locator('label')).toHaveText(['あとの項目', 'まえの項目']);
  });

  test('編集の画面：S-16 の「編集」で開くと、今の名前とチェックが入り、「保存する」「削除」「キャンセル」が出る', async ({ page }) => {
    await page.goto('/roles');
    await roleRow(page, '一般社員').getByRole('button', { name: '編集' }).click();
    await expect(page).toHaveURL(`/roles/${IPPAN_ID}/edit`);
    await expect(page.getByRole('heading', { name: '権限登録・編集', level: 1 })).toBeVisible();
    await expect(nameField(page)).toHaveValue('一般社員');
    expect(await checkedNames(page)).toEqual(IPPAN_PERMISSION_NAMES);
    await expect(button(page, '保存する')).toBeEnabled();
    // 削除できない権限でも「削除」は押せる（押したあとに文を出す）
    await expect(button(page, '削除')).toBeEnabled();
    await expect(button(page, 'キャンセル')).toBeEnabled();
    await expect(button(page, '登録する')).toHaveCount(0);
  });

  for (const { label, path } of [
    { label: '権限項目の一覧（H-06）', path: '/api/permissions' },
    { label: '編集する権限（H-02）', path: `/api/roles/${IPPAN_ID}` },
  ]) {
    test(`読み込み中：${label}が返るまで、見出しと読み込み中の印を出し、入力欄は出さない`, async ({ page }) => {
      const release = await holdRequests(page, 'GET', path);
      await page.goto(`/roles/${IPPAN_ID}/edit`);
      await expect(page.getByRole('heading', { name: '権限登録・編集' })).toBeVisible();
      await expect(page.getByTestId('role-form-loading')).toBeVisible();
      await expect(page.getByRole('textbox')).toHaveCount(0);
      await expect(page.getByRole('checkbox')).toHaveCount(0);
      release();
      await expect(nameField(page)).toHaveValue('一般社員');
      await expect(page.getByTestId('role-form-loading')).toHaveCount(0);
    });
  }

  for (const { path, status, text } of [
    { path: `/api/roles/${IPPAN_ID}`, status: 403, text: FORBIDDEN },
    { path: `/api/roles/${IPPAN_ID}`, status: 404, text: NOT_FOUND },
    { path: `/api/roles/${IPPAN_ID}`, status: 500, text: SYSTEM_ERROR },
    { path: '/api/permissions', status: 403, text: FORBIDDEN },
    { path: '/api/permissions', status: 500, text: SYSTEM_ERROR },
  ]) {
    test(`読み込みの失敗：GET ${path} が ${status} なら、S-19 の文を出す`, async ({ page }) => {
      await replaceResponse(page, 'GET', path, apiFailure(status, 'サーバーの中の詳しい文'));
      await page.goto(`/roles/${IPPAN_ID}/edit`);
      await expect(errorPage(page)).toHaveText(text);
      await expect(page.getByRole('link', { name: '最初の画面へ' })).toBeVisible();
      await expect(page.getByRole('textbox')).toHaveCount(0);
      await expect(page.getByText('サーバーの中の詳しい文')).toHaveCount(0);
    });
  }

  test('読み込みの失敗：つながらないときは、S-19（システムの不具合）の文を出す', async ({ page }) => {
    await page.route(
      (url) => url.pathname === '/api/permissions',
      (route) => route.abort(),
    );
    await page.goto('/roles/new');
    await expect(errorPage(page)).toHaveText(SYSTEM_ERROR);
  });

  test('読み込みが 401 なら、ログイン画面に移る', async ({ page }) => {
    await replaceResponse(page, 'GET', '/api/permissions', apiFailure(401, 'ログインしてください。'));
    await page.goto('/roles/new');
    await expect(page).toHaveURL(/\/login\?redirect=%2Froles%2Fnew/);
  });

  for (const id of ['abc', '0', '-1', '1.5', '01', '1234567890123456789']) {
    test(`URL の id が正の整数でない（${id}）なら、「ページが見つかりません。」を出し、API を呼ばない`, async ({ page }) => {
      const requests = countRequests(page, 'GET', /^\/api\/(roles|permissions)/);
      await page.goto(`/roles/${id}/edit`);
      await expect(errorPage(page)).toHaveText(NOT_FOUND);
      await expect(page.getByRole('textbox')).toHaveCount(0);
      expect(requests.count).toBe(0);
    });
  }

  test('ない権限の id なら、「ページが見つかりません。」を出す', async ({ page }) => {
    await page.goto('/roles/999999/edit');
    await expect(errorPage(page)).toHaveText(NOT_FOUND);
    await expect(page.getByRole('textbox')).toHaveCount(0);
  });

  for (const path of ['/roles/new', `/roles/${SOUMU_ID}/edit`]) {
    test(`「権限を見る」だけで「権限を管理する」がない人が ${path} を開くと、権限がない文を出し、API を呼ばない`, async ({ page }) => {
      await withoutPermissions(page, ['PERMISSION_MANAGE']);
      const requests = countRequests(page, 'GET', /^\/api\/(roles|permissions)/);
      await page.goto(path);
      await expect(errorPage(page)).toHaveText(FORBIDDEN);
      await expect(page.getByRole('textbox')).toHaveCount(0);
      expect(requests.count).toBe(0);
    });
  }
});

test.describe('S-17 権限登録・編集：登録（PC）', () => {
  useSoumuOnPc();

  test('入力の誤り：名前もチェックもなければ、2つの欄の下に文を出し、送らない', async ({ page }) => {
    await openNew(page);
    const posts = countRequests(page, 'POST', '/api/roles');
    await button(page, '登録する').click();
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(nameField(page)).toHaveAccessibleDescription(NAME_REQUIRED);
    await expect(permissionField(page).getByText(PERMISSION_REQUIRED, { exact: true })).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    await expect(page).toHaveURL('/roles/new');
    expect(posts.count).toBe(0);
  });

  test('入力の誤り：名前が空白（全角も）だけなら「入力してください」、31文字なら「30文字以内」を出し、送らない', async ({ page }) => {
    await openNew(page);
    const posts = countRequests(page, 'POST', '/api/roles');
    await checkbox(page, '備品一覧を見る').check();
    await nameField(page).fill(' 　 ');
    await button(page, '登録する').click();
    await expect(nameField(page)).toHaveAccessibleDescription(NAME_REQUIRED);
    await expect(page.getByText(PERMISSION_REQUIRED)).toHaveCount(0);

    // 31文字（入力欄は切らない）
    const tooLong = PREFIX + 'あ'.repeat(26);
    await nameField(page).fill(tooLong);
    await expect(nameField(page)).toHaveValue(tooLong);
    await button(page, '登録する').click();
    await expect(nameField(page)).toHaveAccessibleDescription(NAME_TOO_LONG);
    expect(posts.count).toBe(0);
  });

  test('入力の誤り：欄を直すと、その欄の文だけが消える', async ({ page }) => {
    await openNew(page);
    await button(page, '登録する').click();
    await expect(page.getByText(NAME_REQUIRED)).toBeVisible();
    await expect(page.getByText(PERMISSION_REQUIRED)).toBeVisible();
    await nameField(page).fill('あ');
    await expect(page.getByText(NAME_REQUIRED)).toHaveCount(0);
    await expect(page.getByText(PERMISSION_REQUIRED)).toBeVisible();
    await checkbox(page, '権限を見る').check();
    await expect(page.getByText(PERMISSION_REQUIRED)).toHaveCount(0);
  });

  test('前後の空白を除いて30文字ちょうどなら登録でき、緑の帯を出して S-16 に移る。ログイン中の人は読み直さない', async ({
    page,
  }) => {
    const name = PREFIX + 'あ'.repeat(25);
    await openNew(page);
    const posts = countRequests(page, 'POST', '/api/roles');
    const meRequests = countRequests(page, 'GET', '/api/auth/me');
    await nameField(page).fill(`　 ${name} 　`);
    await checkbox(page, '権限を見る').check();
    await checkbox(page, '備品一覧を見る').check();
    await button(page, '登録する').click();

    await expect(bar(page)).toHaveText(`登録しました（${name}）`);
    await expect(bar(page)).toHaveAttribute('role', 'status');
    await expect(page).toHaveURL('/roles');
    await expect(roleRow(page, name).getByRole('cell').nth(1)).toHaveText('備品一覧を見る、権限を見る');
    expect(posts.count).toBe(1);
    const sent = posts.bodies[0] as { name: string; permissionCodes: string[] };
    expect(Object.keys(sent).sort()).toEqual(['name', 'permissionCodes']);
    expect(sent.name).toBe(name);
    expect([...sent.permissionCodes].sort()).toEqual(['EQUIPMENT_VIEW', 'PERMISSION_VIEW']);
    expect(meRequests.count).toBe(0);
  });

  test('登録の完了の文は、サーバーが返した名前を使う', async ({ page }) => {
    await openNew(page);
    await replaceResponse(page, 'POST', '/api/roles', (route) =>
      route.fulfill({
        status: 201,
        json: {
          status: 201,
          message: '',
          data: { id: 999, name: 'サーバーが返した名前', permissions: [], userCount: 0 },
          errors: null,
        },
      }),
    );
    await nameField(page).fill(`${PREFIX}入力した名前`);
    await checkbox(page, '権限を見る').check();
    await button(page, '登録する').click();
    await expect(bar(page)).toHaveText('登録しました（サーバーが返した名前）');
  });

  test('ほかの権限と同じ名前なら、サーバーの文を名前の欄の下に出し、入力は残す', async ({ page }) => {
    await openNew(page);
    await nameField(page).fill('総務');
    await checkbox(page, '権限を見る').check();
    await button(page, '登録する').click();
    await expect(nameField(page)).toHaveAccessibleDescription(NAME_USED);
    await expect(bar(page)).toHaveCount(0);
    await expect(page).toHaveURL('/roles/new');
    await expect(nameField(page)).toHaveValue('総務');
    await expect(checkbox(page, '権限を見る')).toBeChecked();
    await expect(button(page, '登録する')).toBeEnabled();
  });

  test('名前の欄で Enter キーを押すと、「登録する」と同じになる', async ({ page }) => {
    const name = `${PREFIX}エンター`;
    await openNew(page);
    await checkbox(page, '権限を見る').check();
    await nameField(page).fill(name);
    await nameField(page).press('Enter');
    await expect(bar(page)).toHaveText(`登録しました（${name}）`);
    await expect(page).toHaveURL('/roles');
    await expect(roleRow(page, name)).toHaveCount(1);
  });

  test('処理中は「登録する」「キャンセル」が押せず、2回押しても1回だけ送る', async ({ page }) => {
    const name = `${PREFIX}二重押し`;
    await openNew(page);
    await nameField(page).fill(name);
    await checkbox(page, '権限を見る').check();
    const release = await holdRequests(page, 'POST', '/api/roles');
    const posts = countRequests(page, 'POST', '/api/roles');
    await button(page, '登録する').dblclick();
    await expect(button(page, '登録する')).toBeDisabled();
    await expect(button(page, 'キャンセル')).toBeDisabled();
    release();
    await expect(page).toHaveURL('/roles');
    expect(posts.count).toBe(1);
  });
});

test.describe('S-17 権限登録・編集：保存（PC）', () => {
  useSoumuOnPc();

  test('名前とチェックを変えて保存すると、緑の帯を出して S-16 に移り、ログイン中の人を読み直す', async ({ page }) => {
    const before = `${PREFIX}経理`;
    const after = `${PREFIX}経理2`;
    const id = await addRole(page, before);
    // いちど変えて、version を最初の値（0）でなくしておく
    const first = await readRole(page, id);
    const changed = await callApi(page, 'PUT', `/api/roles/${id}`, {
      name: before,
      permissionCodes: first.permissionCodes,
      version: first.version,
    });
    expect(changed.status).toBe(200);
    const { version } = await readRole(page, id);
    expect(version).toBeGreaterThan(first.version);
    const meRequests = countRequests(page, 'GET', '/api/auth/me');
    await openEdit(page, id, before);
    const puts = countRequests(page, 'PUT', `/api/roles/${id}`);
    await nameField(page).fill(after);
    await checkbox(page, '備品一覧を見る').uncheck();
    await checkbox(page, '貸出履歴を見る').check();
    // 画面を開いたときの A-03 を数え終えてから押す
    const openedCount = meRequests.count;
    await button(page, '保存する').click();

    await expect(bar(page)).toHaveText(`保存しました（${after}）`);
    await expect(page).toHaveURL('/roles');
    await expect(roleRow(page, after).getByRole('cell').nth(1)).toHaveText('貸出履歴を見る');
    await expect(roleRow(page, before)).toHaveCount(0);
    expect(puts.bodies).toEqual([{ name: after, permissionCodes: ['LOAN_HISTORY_VIEW'], version }]);
    await expect.poll(() => meRequests.count).toBeGreaterThan(openedCount);
  });

  test('保存の完了の文は、サーバーが返した名前を使う', async ({ page }) => {
    await openEdit(page, IPPAN_ID, '一般社員');
    const current = await readRole(page, IPPAN_ID);
    await replaceResponse(page, 'PUT', `/api/roles/${IPPAN_ID}`, (route) =>
      route.fulfill({ json: { status: 200, message: '', data: { ...current, name: 'サーバーが返した名前' }, errors: null } }),
    );
    await button(page, '保存する').click();
    await expect(bar(page)).toHaveText('保存しました（サーバーが返した名前）');
  });

  test('編集の画面でも、名前の欄で Enter キーを押すと「保存する」と同じになる', async ({ page }) => {
    const name = `${PREFIX}エンター保存`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    await nameField(page).fill(`${name}2`);
    await nameField(page).press('Enter');
    await expect(bar(page)).toHaveText(`保存しました（${name}2）`);
    await expect(page).toHaveURL('/roles');
    expect((await readRole(page, id)).name).toBe(`${name}2`);
  });

  test('自分の権限から「権限を見る」が外れる保存では、移った先が権限がない画面になり、メニューからも消える', async ({ page }) => {
    await openEdit(page, SOUMU_ID, '総務');
    const current = await readRole(page, SOUMU_ID);
    // 最初の権限は変えないように、保存の返事と、そのあとの A-03 の返事を差し替える
    await replaceResponse(page, 'PUT', `/api/roles/${SOUMU_ID}`, (route) =>
      route.fulfill({ json: { status: 200, message: '', data: current, errors: null } }),
    );
    await withoutPermissions(page, ['PERMISSION_VIEW']);
    await button(page, '保存する').click();
    await expect(bar(page)).toHaveText('保存しました（総務）');
    await expect(page).toHaveURL('/roles');
    await expect(errorPage(page)).toHaveText(FORBIDDEN);
    await expect(page.getByTestId('header-menu').getByRole('link', { name: '権限一覧' })).toHaveCount(0);
  });

  test('保存のあとの読み直し（A-03）に失敗しても、何も出さず、前の権限のまま一覧を出す', async ({ page }) => {
    const name = `${PREFIX}読み直し`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    await replaceResponse(page, 'GET', '/api/auth/me', apiFailure(500, 'サーバーの中の詳しい文'));
    const failed = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/auth/me' && r.status() === 500);
    await button(page, '保存する').click();
    await failed;
    await expect(page).toHaveURL('/roles');
    await expect(roleRow(page, name)).toHaveCount(1);
    await expect(bar(page)).toHaveText(`保存しました（${name}）`);
    await expect(page.getByTestId('header-menu').getByRole('link', { name: '権限一覧' })).toBeVisible();
    await expect(page.getByText('サーバーの中の詳しい文')).toHaveCount(0);
  });

  test('ほかの人が先に保存していたら（409）、赤の帯を出して画面は移らず、入力は残る', async ({ page }) => {
    const name = `${PREFIX}競合`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    const { version } = await readRole(page, id);
    const other = await callApi(page, 'PUT', `/api/roles/${id}`, {
      name: `${PREFIX}相手の名前`,
      permissionCodes: ['PERMISSION_VIEW'],
      version,
    });
    expect(other.status).toBe(200);
    await nameField(page).fill(`${PREFIX}自分の名前`);
    await button(page, '保存する').click();

    await expect(bar(page)).toHaveText(CONFLICT);
    await expect(bar(page)).toHaveAttribute('role', 'alert');
    await expect(page).toHaveURL(`/roles/${id}/edit`);
    await expect(nameField(page)).toHaveValue(`${PREFIX}自分の名前`);
    await expect(button(page, '保存する')).toBeEnabled();
    expect((await readRole(page, id)).name).toBe(`${PREFIX}相手の名前`);
    // 次の操作（削除の確認を開く）で、前の帯は消える
    await button(page, '削除').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
  });

  test('ほかの人が先に削除していたら（404）、赤の帯を出して画面は移らない', async ({ page }) => {
    const name = `${PREFIX}先に削除`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    expect((await callApi(page, 'DELETE', `/api/roles/${id}`)).status).toBe(200);
    await button(page, '保存する').click();
    await expect(bar(page)).toHaveText(TARGET_NOT_FOUND);
    await expect(page).toHaveURL(`/roles/${id}/edit`);
    await expect(nameField(page)).toHaveValue(name);
  });

  test('権限を管理できる人が0人になる保存は、赤の帯を出して画面は移らず、権限は変わらない', async ({ page }) => {
    // 前提：「権限を管理する」を持つ使用中の権限は、総務だけ（ほかにあると、保存できてしまう）
    const others = (await listRoles(page)).filter(
      (r) => r.id !== SOUMU_ID && r.userCount > 0 && r.permissions.some((p) => p.code === 'PERMISSION_MANAGE'),
    );
    expect(others).toEqual([]);
    await openEdit(page, SOUMU_ID, '総務');
    await checkbox(page, '権限を管理する').uncheck();
    await button(page, '保存する').click();
    await expect(bar(page)).toHaveText(NO_MANAGER);
    await expect(page).toHaveURL(`/roles/${SOUMU_ID}/edit`);
    await expect(checkbox(page, '権限を管理する')).not.toBeChecked();
    expect((await readRole(page, SOUMU_ID)).permissionCodes).toContain('PERMISSION_MANAGE');
    // 次に「保存する」を押すと、入力の誤りで止まるときも、前の帯は消える
    const puts = countRequests(page, 'PUT', `/api/roles/${SOUMU_ID}`);
    await nameField(page).fill('');
    await button(page, '保存する').click();
    await expect(page.getByText(NAME_REQUIRED)).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    expect(puts.count).toBe(0);
  });

  test('サーバーが権限項目の誤り（400）を返したら、権限項目の欄の下に出し、帯は出さない', async ({ page }) => {
    await openEdit(page, IPPAN_ID, '一般社員');
    await replaceResponse(
      page,
      'PUT',
      `/api/roles/${IPPAN_ID}`,
      apiFailure(400, INVALID, [{ field: 'permissionCodes', message: PERMISSION_REQUIRED }]),
    );
    await button(page, '保存する').click();
    await expect(permissionField(page).getByText(PERMISSION_REQUIRED, { exact: true })).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    await expect(page).toHaveURL(`/roles/${IPPAN_ID}/edit`);
  });

  for (const { label, fulfill, text } of [
    {
      label: 'errors のない 400',
      fulfill: apiFailure(400, INVALID),
      text: INVALID,
    },
    {
      label: '403',
      fulfill: apiFailure(403, 'この操作を行う権限がありません。'),
      text: 'この操作を行う権限がありません。',
    },
    {
      label: '503',
      fulfill: apiFailure(503, BUSY_SERVER),
      text: BUSY_SERVER,
    },
    {
      label: 'JSON でない 502',
      fulfill: (route: Route) => route.fulfill({ status: 502, body: 'Bad Gateway' }),
      text: SYSTEM_ERROR,
    },
    { label: 'つながらない', fulfill: (route: Route) => route.abort(), text: SYSTEM_ERROR },
  ]) {
    test(`保存の失敗（${label}）：赤の帯を出して画面は移らず、入力は残る`, async ({ page }) => {
      await openEdit(page, IPPAN_ID, '一般社員');
      await replaceResponse(page, 'PUT', `/api/roles/${IPPAN_ID}`, fulfill);
      await nameField(page).fill('直した名前');
      await button(page, '保存する').click();
      await expect(bar(page)).toHaveText(text);
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(page).toHaveURL(`/roles/${IPPAN_ID}/edit`);
      await expect(nameField(page)).toHaveValue('直した名前');
      await expect(button(page, '保存する')).toBeEnabled();
    });
  }

  test('保存が 401 なら、ログイン画面に移る', async ({ page }) => {
    await openEdit(page, IPPAN_ID, '一般社員');
    await replaceResponse(page, 'PUT', `/api/roles/${IPPAN_ID}`, apiFailure(401, 'ログインしてください。'));
    await button(page, '保存する').click();
    await expect(page).toHaveURL(`/login?redirect=%2Froles%2F${IPPAN_ID}%2Fedit`);
  });

  test('保存の処理中は「保存する」「削除」「キャンセル」が押せず、2回押しても1回だけ送る', async ({ page }) => {
    const name = `${PREFIX}保存中`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    const release = await holdRequests(page, 'PUT', `/api/roles/${id}`);
    const puts = countRequests(page, 'PUT', `/api/roles/${id}`);
    await button(page, '保存する').dblclick();
    await expect(button(page, '保存する')).toBeDisabled();
    await expect(button(page, '削除')).toBeDisabled();
    await expect(button(page, 'キャンセル')).toBeDisabled();
    release();
    await expect(page).toHaveURL('/roles');
    expect(puts.count).toBe(1);
  });
});

test.describe('S-17 権限登録・編集：削除（PC）', () => {
  useSoumuOnPc();

  const deleteDialog = (page: Page, name: string) => page.getByRole('dialog', { name: `${name}を削除します。` });

  test('削除の確認：読み込んだ名前で出て、「キャンセル」や窓の外を押すと、消さずに閉じる', async ({ page }) => {
    const name = `${PREFIX}確認`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    const deletes = countRequests(page, 'DELETE', `/api/roles/${id}`);
    // 入力欄を直していても、直す前の名前で確かめる
    await nameField(page).fill(`${PREFIX}直しかけ`);
    await button(page, '削除').click();
    const dialog = deleteDialog(page, name);
    await expect(dialog).toHaveText(`${name}を削除します。キャンセル削除する`);
    await dialog.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await button(page, '削除').click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(deletes.count).toBe(0);
    await expect(nameField(page)).toHaveValue(`${PREFIX}直しかけ`);
    expect((await readRole(page, id)).name).toBe(name);
  });

  test('削除すると、緑の帯を出して S-16 に移り、「戻る」で編集画面に戻らない。ログイン中の人は読み直さない', async ({ page }) => {
    const name = `${PREFIX}消す`;
    const id = await addRole(page, name);
    await page.goto('/roles');
    await roleRow(page, name).getByRole('button', { name: '編集' }).click();
    await expect(nameField(page)).toHaveValue(name);
    const meRequests = countRequests(page, 'GET', '/api/auth/me');
    // 入力欄を直していても、確認の文と完了の文は、開いたときに読んだ名前
    await nameField(page).fill(`${PREFIX}直しかけ`);
    await button(page, '削除').click();
    await deleteDialog(page, name).getByRole('button', { name: '削除する' }).click();

    await expect(bar(page)).toHaveText(`削除しました（${name}）`);
    await expect(page).toHaveURL('/roles');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('role-row').first()).toBeVisible();
    await expect(roleRow(page, name)).toHaveCount(0);
    expect((await listRoles(page)).map((r) => r.id)).not.toContain(id);
    await page.goBack();
    await expect(page).toHaveURL('/roles');
    await expect(page.getByRole('heading', { name: '権限一覧' })).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    expect(meRequests.count).toBe(0);
  });

  test('使っている人がいる権限は、ダイアログを閉じて、人数の入った文を赤の帯で出す', async ({ page }) => {
    const soumu = (await listRoles(page)).find((r) => r.id === SOUMU_ID)!;
    expect(soumu.userCount).toBeGreaterThan(0);
    await openEdit(page, SOUMU_ID, '総務');
    await button(page, '削除').click();
    await deleteDialog(page, '総務').getByRole('button', { name: '削除する' }).click();
    await expect(bar(page)).toHaveText(`この権限を使っている人がいるため削除できません（${soumu.userCount}人）`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(`/roles/${SOUMU_ID}/edit`);
    expect((await listRoles(page)).map((r) => r.id)).toContain(SOUMU_ID);
  });

  test('一般社員の権限は、ダイアログを閉じて「削除できません」を赤の帯で出す', async ({ page }) => {
    // 前提：使っている人がいる（削除の守りが壊れていても、消えない）
    expect((await listRoles(page)).find((r) => r.id === IPPAN_ID)!.userCount).toBeGreaterThan(0);
    await openEdit(page, IPPAN_ID, '一般社員');
    await button(page, '削除').click();
    await deleteDialog(page, '一般社員').getByRole('button', { name: '削除する' }).click();
    await expect(bar(page)).toHaveText(IPPAN_UNDELETABLE);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(`/roles/${IPPAN_ID}/edit`);
    expect((await listRoles(page)).map((r) => r.id)).toContain(IPPAN_ID);
  });

  test('ほかの人が先に削除していたら（404）、ダイアログを閉じて赤の帯を出し、画面は移らない', async ({ page }) => {
    const name = `${PREFIX}消えた`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    expect((await callApi(page, 'DELETE', `/api/roles/${id}`)).status).toBe(200);
    await button(page, '削除').click();
    await deleteDialog(page, name).getByRole('button', { name: '削除する' }).click();
    await expect(bar(page)).toHaveText(TARGET_NOT_FOUND);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(`/roles/${id}/edit`);
  });

  for (const { label, fulfill, text } of [
    {
      label: '403',
      fulfill: apiFailure(403, 'この操作を行う権限がありません。'),
      text: 'この操作を行う権限がありません。',
    },
    { label: '503', fulfill: apiFailure(503, BUSY_SERVER), text: BUSY_SERVER },
    {
      label: 'JSON でない 502',
      fulfill: (route: Route) => route.fulfill({ status: 502, body: 'Bad Gateway' }),
      text: SYSTEM_ERROR,
    },
    { label: 'つながらない', fulfill: (route: Route) => route.abort(), text: SYSTEM_ERROR },
  ]) {
    test(`削除の失敗（${label}）：ダイアログを閉じて赤の帯を出し、画面は移らず、入力は残る`, async ({ page }) => {
      const name = `${PREFIX}削除失敗`;
      const id = await addRole(page, name);
      await openEdit(page, id, name);
      await replaceResponse(page, 'DELETE', `/api/roles/${id}`, fulfill);
      await nameField(page).fill(`${PREFIX}直しかけ`);
      await button(page, '削除').click();
      await deleteDialog(page, name).getByRole('button', { name: '削除する' }).click();
      await expect(bar(page)).toHaveText(text);
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL(`/roles/${id}/edit`);
      await expect(nameField(page)).toHaveValue(`${PREFIX}直しかけ`);
      await expect(button(page, '削除')).toBeEnabled();
    });
  }

  test('削除の処理中は、ダイアログを閉じられず、どのボタンも押せない。送るのは1回だけ', async ({ page }) => {
    const name = `${PREFIX}削除中`;
    const id = await addRole(page, name);
    await openEdit(page, id, name);
    const release = await holdRequests(page, 'DELETE', `/api/roles/${id}`);
    const deletes = countRequests(page, 'DELETE', `/api/roles/${id}`);
    await button(page, '削除').click();
    const dialog = deleteDialog(page, name);
    await dialog.getByRole('button', { name: '削除する' }).dblclick();
    await expect(dialog.getByRole('button', { name: '削除する' })).toBeDisabled();

    // 「キャンセル」・窓の外・Esc のどれでも閉じない
    // 閉じる動きの途中は「見えている」と判定されるので、動きが終わる時間を待ってから確かめる
    for (const close of [
      () => dialog.getByRole('button', { name: 'キャンセル' }).click(),
      () => page.mouse.click(5, 5),
      () => page.keyboard.press('Escape'),
    ]) {
      await close();
      await page.waitForTimeout(DIALOG_CLOSE_MS);
      await expect(dialog).toBeVisible();
    }
    // ダイアログの後ろのボタン
    for (const label of ['保存する', '削除', 'キャンセル']) {
      await expect(
        page.locator('form').getByRole('button', { name: label, exact: true, includeHidden: true }),
      ).toBeDisabled();
    }
    release();
    await expect(page).toHaveURL('/roles');
    await expect(bar(page)).toHaveText(`削除しました（${name}）`);
    expect(deletes.count).toBe(1);
  });
});

test.describe('S-17 権限登録・編集：キャンセル（PC）', () => {
  useSoumuOnPc();

  test('何も変えていなければ、確かめずに S-16 に移る（直して元に戻した場合も）', async ({ page }) => {
    await openEdit(page, IPPAN_ID, '一般社員');
    await nameField(page).fill('直した名前');
    await nameField(page).fill('一般社員');
    await checkbox(page, '権限を見る').check();
    await checkbox(page, '権限を見る').uncheck();
    // 外して付け直す（並びが変わっても、組み合わせが同じなら変えていない扱い）
    await checkbox(page, '備品を借りる・返す（自分）').uncheck();
    await checkbox(page, '備品を借りる・返す（自分）').check();
    await button(page, 'キャンセル').click();
    await expect(page).toHaveURL('/roles');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  for (const { label, change, verify } of [
    {
      label: '名前',
      change: (page: Page) => nameField(page).fill('直した名前'),
      verify: (page: Page) => expect(nameField(page)).toHaveValue('直した名前'),
    },
    {
      label: 'チェック',
      change: (page: Page) => checkbox(page, '権限を見る').check(),
      verify: (page: Page) => expect(checkbox(page, '権限を見る')).toBeChecked(),
    },
  ]) {
    test(`${label}を変えていると確かめる。「キャンセル」や窓の外なら残り、「はい」で保存せず S-16 に移る`, async ({ page }) => {
      await openEdit(page, IPPAN_ID, '一般社員');
      const puts = countRequests(page, 'PUT', `/api/roles/${IPPAN_ID}`);
      await change(page);
      const dialog = page.getByRole('dialog', { name: CANCEL_CONFIRM });

      await button(page, 'キャンセル').click();
      await expect(dialog).toHaveText(`${CANCEL_CONFIRM}キャンセルはい`);
      await dialog.getByRole('button', { name: 'キャンセル' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await verify(page);

      await button(page, 'キャンセル').click();
      await expect(dialog).toBeVisible();
      await page.mouse.click(5, 5);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await verify(page);
      await expect(page).toHaveURL(`/roles/${IPPAN_ID}/edit`);

      await button(page, 'キャンセル').click();
      await dialog.getByRole('button', { name: 'はい' }).click();
      await expect(page).toHaveURL('/roles');
      expect(puts.count).toBe(0);
    });
  }

  test('登録の画面で入力していても同じように確かめる', async ({ page }) => {
    await openNew(page);
    const posts = countRequests(page, 'POST', '/api/roles');
    await nameField(page).fill(`${PREFIX}やめる`);
    await checkbox(page, '権限を見る').check();
    await button(page, 'キャンセル').click();
    await page.getByRole('dialog', { name: CANCEL_CONFIRM }).getByRole('button', { name: 'はい' }).click();
    await expect(page).toHaveURL('/roles');
    await expect(page.getByTestId('role-row').first()).toBeVisible();
    await expect(roleRow(page, `${PREFIX}やめる`)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test('チェックを同じ数のまま入れ替えると、変えた扱いで確かめる', async ({ page }) => {
    await openEdit(page, IPPAN_ID, '一般社員');
    await checkbox(page, '備品を借りる・返す（自分）').uncheck();
    await checkbox(page, '権限を見る').check();
    await button(page, 'キャンセル').click();
    await expect(page.getByRole('dialog', { name: CANCEL_CONFIRM })).toBeVisible();
    await expect(page).toHaveURL(`/roles/${IPPAN_ID}/edit`);
  });

  test('ブラウザの「戻る」で移るときは、入力を変えていても確かめない', async ({ page }) => {
    await page.goto('/roles');
    await roleRow(page, '一般社員').getByRole('button', { name: '編集' }).click();
    await expect(nameField(page)).toHaveValue('一般社員');
    await nameField(page).fill('直した名前');
    await page.goBack();
    await expect(page).toHaveURL('/roles');
    await expect(page.getByRole('heading', { name: '権限一覧' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('メニューで移るときは、入力を変えていても確かめない', async ({ page }) => {
    await openNew(page);
    await nameField(page).fill(`${PREFIX}メニュー`);
    await page.getByTestId('header-menu').getByRole('link', { name: '権限一覧' }).click();
    await expect(page).toHaveURL('/roles');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('S-17 権限登録・編集：そのほか', () => {
  test('一般社員が開くと、権限がない文が出て、API を呼ばない', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'PCだけの画面（画面一覧 7章）');
    await loginAs(page, 'ippan');
    const requests = countRequests(page, 'GET', /^\/api\/(roles|permissions)/);
    await page.goto('/roles/new');
    await expect(errorPage(page)).toHaveText(FORBIDDEN);
    expect(requests.count).toBe(0);
    await page.getByRole('link', { name: '最初の画面へ' }).click();
    await expect(page).toHaveURL('/my-equipment');
  });

  test('ログインしていないと、ログイン画面に移る', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'PCだけの画面（画面一覧 7章）');
    await page.goto('/roles/new');
    await expect(page).toHaveURL('/login?redirect=%2Froles%2Fnew');
    await expect(page.getByRole('button', { name: 'ログイン', exact: true })).toBeVisible();
  });

  test('狭い画面（スマートフォン）でも、チェックの並びは折り返し、画面全体は横にスクロールしない', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'smartphone', 'スマートフォンの大きさで確かめる');
    await loginAs(page, 'soumu');
    await openNew(page);
    await expect(page.getByRole('checkbox')).toHaveCount(18);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
