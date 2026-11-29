// S-07 備品一覧の画面のテスト（画面設計 10章、詳細設計 equipment/management/S-07_備品一覧.md、テスト方針 5章）。
// S-07 はスマートフォン優先の画面（画面一覧 7章）なので、スマートフォンと PC の両方の大きさで動かす。
// 期待する結果は、実装ではなく、画面設計 10章と S-07 の詳細設計（3章の項目、5章の操作、6章の状態、9章のメッセージ）から決めた。
//
// 備品を作る API は、C-03 だけで、管理状態が「廃棄」「不明」の備品や、今月確認済みの備品を作る手段がない。
// そのため、一覧・確認・種別の API（C-01・C-06・K-01）の返事は、page.route で差し替える（S-05 のテストと同じ。2026-11-25 に人が決めた）。
// 画面から API への送り方（探す条件の値）は、差し替えた API が受け取った値で確かめる。
// 本物の Server と本物のログインでは、「ログインしていれば全員が開ける」「本物の C-01 が、画面の送る値を受け付ける」ことを確かめる。
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

type Status = 'MANAGED' | 'DISPOSED' | 'MISSING';
type Item = {
  id: number;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  status: Status;
  loanStatus: 'IN_STOCK' | 'LENT';
  borrowerName: string | null;
  lastConfirmedOn: string | null;
  confirmedThisMonth: boolean;
};
type Reply = { status: number; message: string };

const SYSTEM_ERROR = '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。';
const KEYWORD_PLACEHOLDER = '管理番号・メーカー・モデル・シリアルNo・借用者で探す';
/** 「確認した」の返事の、確認した日（差し替えた API が返す） */
const CONFIRMED_ON = '2026-11-29';

function item(n: number, overrides: Partial<Item> = {}): Item {
  return {
    id: 100 + n,
    managementNo: `A${String(n).padStart(3, '0')}`,
    categoryName: 'PC',
    maker: 'Lenovo',
    model: `ThinkPad X${n}`,
    status: 'MANAGED',
    loanStatus: 'LENT',
    borrowerName: '山田太郎',
    lastConfirmedOn: '2026-10-20',
    confirmedThisMonth: false,
    ...overrides,
  };
}

/** 備品が count 件ある（管理番号 A001 から） */
function manyItems(count: number): Item[] {
  return Array.from({ length: count }, (_, i) => item(i + 1));
}

/** 差し替えた API の状態。テストが、返事・遅れ・エラーを入れ替える */
type Mock = {
  items: Item[];
  /** C-01 が受け取った探す条件（呼ばれた順） */
  queries: URLSearchParams[];
  /** C-06 が呼ばれた備品の id */
  confirmedIds: number[];
  listReply: Reply | null;
  confirmReply: Reply | null;
  categoriesReply: Reply | null;
  /** 入れると、その Promise が終わるまで返事を出さない */
  listGate: Promise<void> | null;
  confirmGate: Promise<void> | null;
  /** true なら、確認の送信がつながらない */
  networkDown: boolean;
};

const ok = (data: unknown) => ({ status: 200, message: '', data, errors: null });
const fail = (reply: Reply) => ({ status: reply.status, message: reply.message, data: null, errors: null });

function respond(route: Route, reply: Reply | null, data: unknown) {
  return route.fulfill({
    status: reply ? reply.status : 200,
    contentType: 'application/json',
    body: JSON.stringify(reply ? fail(reply) : ok(data)),
  });
}

/** テストが返事を出す時を決めるための、手で開ける門 */
function gate(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

const CATEGORIES = [
  { id: 1, name: 'PC', initial: 'P', equipmentCount: 3, version: 0 },
  { id: 2, name: 'モニター', initial: 'M', equipmentCount: 2, version: 0 },
];

async function mockApis(page: Page, items: Item[]): Promise<Mock> {
  const mock: Mock = {
    items,
    queries: [],
    confirmedIds: [],
    listReply: null,
    confirmReply: null,
    categoriesReply: null,
    listGate: null,
    confirmGate: null,
    networkDown: false,
  };
  await page.route('**/api/categories', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    await respond(route, mock.categoriesReply, CATEGORIES);
  });
  // C-01（/api/equipment?…）。絞り込みは Server の仕事なので、ここでは、件数とページ分け（50件ずつ）だけを返す
  await page.route(/\/api\/equipment(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    const params = new URL(route.request().url()).searchParams;
    mock.queries.push(params);
    await mock.listGate;
    const pageNo = Number(params.get('page') ?? '1');
    const size = 50;
    await respond(route, mock.listReply, {
      items: mock.items.slice((pageNo - 1) * size, pageNo * size),
      page: pageNo,
      size,
      totalCount: mock.items.length,
      totalPages: Math.ceil(mock.items.length / size),
    });
  });
  // C-06（/api/equipment/{id}/confirmation）
  await page.route(/\/api\/equipment\/\d+\/confirmation$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    const id = Number(/equipment\/(\d+)\/confirmation/.exec(route.request().url())?.[1]);
    mock.confirmedIds.push(id);
    if (mock.networkDown) {
      await route.abort('failed');
      return;
    }
    await mock.confirmGate;
    const target = mock.items.find((i) => i.id === id);
    if (!mock.confirmReply && target) {
      Object.assign(target, { lastConfirmedOn: CONFIRMED_ON, confirmedThisMonth: true });
    }
    await respond(route, mock.confirmReply, target ?? null);
  });
  return mock;
}

/** ログインして、差し替えた API で S-07 を開く（探す条件は URL で渡せる） */
async function openList(
  page: Page,
  items: Item[],
  options: { user?: 'soumu' | 'ippan'; path?: string } = {},
): Promise<Mock> {
  await loginAs(page, options.user ?? 'soumu');
  const mock = await mockApis(page, items);
  await page.goto(options.path ?? '/equipment');
  await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
  await expect(page.getByTestId('equipment-loading')).toHaveCount(0);
  await expect(page.getByTestId('equipment-count')).toBeVisible();
  return mock;
}

const isMobile = () => test.info().project.name === 'smartphone';

/** 一覧の1件（PC は表の行、スマートフォンはカード） */
const rows = (page: Page) => page.locator('[data-testid="equipment-row"], [data-testid="equipment-card"]');
const rowOf = (page: Page, managementNo: string) => rows(page).filter({ hasText: managementNo });
const bar = (page: Page) => page.getByTestId('message-bar');
const keywordBox = (page: Page) => page.getByPlaceholder(KEYWORD_PLACEHOLDER);

/** スマートフォンでは、探す条件が折りたたまれているので、「絞り込み」で開く */
async function openFilters(page: Page) {
  if (isMobile()) {
    await page.getByRole('button', { name: /^絞り込み/ }).click();
  }
  await expect(page.getByRole('combobox', { name: '種別' })).toBeVisible();
}

/** C-01 が最後に受け取った探す条件 */
function lastQuery(mock: Mock) {
  const params = mock.queries[mock.queries.length - 1];
  if (!params) {
    return null;
  }
  return {
    keyword: params.get('keyword'),
    categoryId: params.get('categoryId'),
    status: params.getAll('status'),
    loanStatus: params.get('loanStatus'),
    confirm: params.get('confirm'),
    sort: params.get('sort'),
    page: params.get('page'),
  };
}

/** 探す条件の最初の値で C-01 を呼んだときの形 */
const DEFAULT_QUERY = {
  keyword: null,
  categoryId: null,
  status: ['MANAGED', 'MISSING'],
  loanStatus: 'ALL',
  confirm: 'ALL',
  sort: 'managementNo',
  page: '1',
};

/** C-01 が最後に受け取った条件が、最初の値から、changed だけ変わったものになるまで待つ */
async function expectQuery(mock: Mock, changed: Partial<typeof DEFAULT_QUERY>) {
  await expect.poll(() => lastQuery(mock)).toEqual({ ...DEFAULT_QUERY, ...changed });
}

/** 画面のアドレス（URL）が /equipment で、探す条件（? の後ろ）が expected のとおり（条件の並びと「,」の符号化の違いは問わない） */
async function expectSearch(page: Page, expected: string) {
  const pairs = (params: URLSearchParams) => [...params.entries()].map(([name, value]) => `${name}=${value}`).sort();
  await expect
    .poll(() => {
      const url = new URL(page.url());
      return { path: url.pathname, query: pairs(url.searchParams) };
    })
    .toEqual({ path: '/equipment', query: pairs(new URLSearchParams(expected)) });
}

/**
 * 「読み直さない」の確かめ。そのあと、キーワードで探したときに、C-01 が呼ばれた回数が、ちょうど1回だけ増える
 * （待たずに数えると、読み直しが届く前に数えて通ってしまうため）
 */
async function expectNoExtraRead(page: Page, mock: Mock, reads: number) {
  await keywordBox(page).fill('probe');
  await keywordBox(page).press('Enter');
  await expect.poll(() => mock.queries.length).toBe(reads + 1);
}

/** ページの切り替え（MUI の Pagination。role で探す） */
const paginationOf = (page: Page) => page.getByRole('navigation', { name: 'pagination navigation' });

const background = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);

/** 完了の緑の帯（role=status）に、その文が出ている */
async function expectSuccess(page: Page, text: string) {
  await expect(bar(page)).toHaveText(text);
  await expect(bar(page)).toHaveAttribute('role', 'status');
}

/** 操作できなかった赤の帯（role=alert）に、その文が出ている */
async function expectError(page: Page, text: string) {
  await expect(bar(page)).toHaveText(text);
  await expect(bar(page)).toHaveAttribute('role', 'alert');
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

test.describe('S-07 備品一覧：開ける人と、本物の Server とのつながり', () => {
  test('一般社員（権限項目なし）も開ける。本物の C-01 が 200 を返し、「＋ 新規登録」と操作の列は出ない', async ({ page }) => {
    await loginAs(page, 'ippan');
    const response = page.waitForResponse((r) => /\/api\/equipment\?/.test(r.url()));
    await page.goto('/equipment');
    expect((await response).status()).toBe(200);
    await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
    await expect(page.getByTestId('equipment-count')).toHaveText(/^\d+件$/);
    await expect(page.getByTestId('error-page')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '＋ 新規登録' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(0);
  });

  test('最初の条件で、本物の C-01 を呼ぶ：status は、URL に書いていなくても、管理中と不明を必ず送る', async ({ page }) => {
    await loginAs(page, 'soumu');
    const request = page.waitForRequest((r) => /\/api\/equipment\?/.test(r.url()));
    await page.goto('/equipment');
    const params = new URL((await request).url()).searchParams;
    expect(params.getAll('status')).toEqual(['MANAGED', 'MISSING']);
    expect(params.get('loanStatus')).toBe('ALL');
    expect(params.get('confirm')).toBe('ALL');
    expect(params.get('sort')).toBe('managementNo');
    expect(params.get('page')).toBe('1');
    expect(params.has('keyword')).toBe(false);
    expect(params.has('categoryId')).toBe(false);
    // URL には、最初の値の条件を書かない
    await expectSearch(page, '');
  });

  test('総務：「＋ 新規登録」が出て、押すと S-09（/equipment/new）に移る', async ({ page }) => {
    await loginAs(page, 'soumu');
    await page.getByRole('button', { name: '＋ 新規登録' }).click();
    await expect(page).toHaveURL('/equipment/new');
  });

  test('本物の Server：キーワードで探す・よく使う絞り込み・条件をクリアが、本物の C-01 に受け付けられる（エラー画面にならない）', async ({ page }) => {
    await loginAs(page, 'soumu');
    await keywordBox(page).fill('no-such-equipment-zzz');
    await keywordBox(page).press('Enter');
    await expectSearch(page, 'keyword=no-such-equipment-zzz');
    await expect(page.getByTestId('equipment-count')).toHaveText('0件');
    await openFilters(page);
    await page.getByRole('button', { name: '棚卸対象' }).click();
    await expectSearch(page, 'keyword=no-such-equipment-zzz&confirm=UNCONFIRMED');
    await expect(page.getByTestId('equipment-count')).toHaveText('0件');
    await page.getByRole('button', { name: '保管中で未確認' }).click();
    await expectSearch(page, 'keyword=no-such-equipment-zzz&status=MANAGED&loanStatus=IN_STOCK&confirm=UNCONFIRMED');
    await expect(page.getByTestId('equipment-count')).toHaveText('0件');
    await page.getByRole('button', { name: '条件をクリア' }).click();
    await expectSearch(page, '');
    await expect(keywordBox(page)).toHaveValue('');
    await expect(page.getByTestId('equipment-count')).toHaveText(/^\d+件$/);
    await expect(page.getByTestId('error-page')).toHaveCount(0);
  });

  test('メニューに「備品一覧」が出て、押すと S-07 が開く（一般社員）', async ({ page }) => {
    await loginAs(page, 'ippan');
    await page.goto('/no-such-page');
    if (isMobile()) {
      await page.getByRole('button', { name: 'メニュー' }).click();
      await page.getByRole('menuitem', { name: '備品一覧' }).click();
    } else {
      await page.getByTestId('header-menu').getByRole('link', { name: '備品一覧' }).click();
    }
    await expectSearch(page, '');
    await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
  });
});

test.describe('S-07 備品一覧：表示', () => {
  const mixed = () => [
    item(1),
    item(15, { managementNo: 'E015', categoryName: 'モニター', maker: 'EIZO', model: 'EV2485', loanStatus: 'IN_STOCK', borrowerName: null, lastConfirmedOn: '2026-11-02', confirmedThisMonth: true }),
    // 管理状態が不明・廃棄のときは、貸出の記録が残っていても、貸出状態と借用者は「―」（10章 No.2）
    item(3, { managementNo: 'D003', status: 'MISSING', lastConfirmedOn: '2026-08-10' }),
    item(9, { managementNo: 'X009', status: 'DISPOSED', maker: null, model: null, loanStatus: 'IN_STOCK', borrowerName: null, lastConfirmedOn: null }),
  ];

  test('件数が「N件」で出て、並びは API が返した順のまま', async ({ page }) => {
    await openList(page, [item(3), item(1), item(2)]);
    await expect(page.getByTestId('equipment-count')).toHaveText('3件');
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(0)).toContainText('A003');
    await expect(rows(page).nth(1)).toContainText('A001');
    await expect(rows(page).nth(2)).toContainText('A002');
  });

  test('PC（表）：列の見出しと、備品1件の項目（管理中・不明・廃棄、ないときは「―」）', async ({ page }) => {
    test.skip(isMobile(), '表は PC の表示');
    await openList(page, mixed());
    await expect(page.getByRole('columnheader')).toHaveText([
      '管理番号', '種別', 'メーカー', 'モデル', '管理状態', '貸出状態', '借用者', '最終確認日', '操作',
    ]);
    await expect(rowOf(page, 'A001').getByRole('cell')).toHaveText([
      'A001', 'PC', 'Lenovo', 'ThinkPad X1', '管理中', '貸出中', '山田太郎', '2026/10/20', '確認した',
    ]);
    await expect(rowOf(page, 'E015').getByRole('cell')).toHaveText([
      'E015', 'モニター', 'EIZO', 'EV2485', '管理中', '保管中', '―', '2026/11/02', '確認済み',
    ]);
    await expect(rowOf(page, 'D003').getByRole('cell')).toHaveText([
      'D003', 'PC', 'Lenovo', 'ThinkPad X3', '不明', '―', '―', '2026/08/10', '',
    ]);
    await expect(rowOf(page, 'X009').getByRole('cell')).toHaveText([
      'X009', 'PC', '―', '―', '廃棄', '―', '―', '―', '',
    ]);
  });

  test('スマートフォン（カード）：備品1件の項目が、表と同じ内容で、文字で出る', async ({ page }) => {
    test.skip(!isMobile(), 'カードはスマートフォンの表示');
    await openList(page, mixed());
    await expect(page.getByTestId('equipment-table')).toHaveCount(0);
    await expect(rowOf(page, 'A001')).toContainText('A001　PC');
    await expect(rowOf(page, 'A001')).toContainText('Lenovo ThinkPad X1');
    await expect(rowOf(page, 'A001')).toContainText('管理中 / 貸出中 / 山田太郎');
    await expect(rowOf(page, 'A001')).toContainText('最終確認日 2026/10/20');
    await expect(rowOf(page, 'E015')).toContainText('管理中 / 保管中 / ―');
    await expect(rowOf(page, 'D003')).toContainText('不明 / ― / ―');
    await expect(rowOf(page, 'X009')).toContainText('廃棄 / ― / ―');
    await expect(rowOf(page, 'X009')).toContainText('最終確認日 ―');
  });

  test('色分け：廃棄は灰色、不明は青色、管理中は色なし。最終確認日は、今月確認済みでないときだけ黄色（管理状態に関わらず）', async ({ page }) => {
    await openList(page, mixed());
    const channels = async (locator: Locator) => {
      const [r, g, b] = ((await background(locator)).match(/[\d.]+/g) ?? []).map(Number);
      return { r: r ?? 0, g: g ?? 0, b: b ?? 0 };
    };
    const managed = await background(rowOf(page, 'A001'));
    // 廃棄＝灰色（赤・緑・青がほぼ同じ）。管理中とは違う
    const disposed = await channels(rowOf(page, 'X009'));
    expect(await background(rowOf(page, 'X009'))).not.toBe(managed);
    expect(Math.abs(disposed.r - disposed.g)).toBeLessThanOrEqual(8);
    expect(Math.abs(disposed.g - disposed.b)).toBeLessThanOrEqual(8);
    // 不明＝青色（青が赤より大きい）
    const missing = await channels(rowOf(page, 'D003'));
    expect(await background(rowOf(page, 'D003'))).not.toBe(managed);
    expect(missing.b).toBeGreaterThan(missing.r + 40);
    // 最終確認日：今月確認済み（E015）は色なし。未確認（A001・不明の D003・未記入の X009）は黄色（赤・緑が青より大きい）
    const confirmedCell = await background(rowOf(page, 'E015').getByTestId('last-confirmed'));
    for (const no of ['A001', 'D003', 'X009']) {
      const cell = rowOf(page, no).getByTestId('last-confirmed');
      expect(await background(cell)).not.toBe(confirmedCell);
      const yellow = await channels(cell);
      expect(yellow.r).toBeGreaterThan(yellow.b + 40);
      expect(yellow.g).toBeGreaterThan(yellow.b + 40);
    }
  });

  test('0件のとき：「0件」と出る（文は足さない）。PC は列の見出しだけの表、スマートフォンはカードなし', async ({ page }) => {
    await openList(page, []);
    await expect(page.getByTestId('equipment-count')).toHaveText('0件');
    await expect(rows(page)).toHaveCount(0);
    if (!isMobile()) {
      await expect(page.getByRole('columnheader')).toHaveText([
        '管理番号', '種別', 'メーカー', 'モデル', '管理状態', '貸出状態', '借用者', '最終確認日', '操作',
      ]);
    }
    await expect(page.getByTestId('error-page')).toHaveCount(0);
  });

  test('読み込み中：探す条件は出したまま、件数と一覧の代わりに読み込み中の印が出る', async ({ page }) => {
    await loginAs(page, 'soumu');
    const mock = await mockApis(page, manyItems(2));
    const g = gate();
    mock.listGate = g.promise;
    await page.goto('/equipment');
    await expect(page.getByTestId('equipment-loading')).toBeVisible();
    await expect(page.getByTestId('equipment-count')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(keywordBox(page)).toBeVisible();
    g.release();
    await expect(page.getByTestId('equipment-count')).toHaveText('2件');
    await expect(page.getByTestId('equipment-loading')).toHaveCount(0);
  });
});

test.describe('S-07 備品一覧：ページの切り替え', () => {
  test('1ページ（50件以下）なら、ページの切り替えは出ない', async ({ page }) => {
    await openList(page, manyItems(50));
    await expect(rows(page)).toHaveCount(50);
    await expect(paginationOf(page)).toHaveCount(0);
  });

  test('51件以上：ページの切り替えが出て、押すと、そのページを読み、URL に page が入る。1に戻すと URL から消える', async ({ page }) => {
    const mock = await openList(page, manyItems(120));
    await expect(page.getByTestId('equipment-count')).toHaveText('120件');
    await expect(rows(page)).toHaveCount(50);
    const pagination = paginationOf(page);
    await expect(pagination).toBeVisible();
    await pagination.getByRole('button', { name: /page 3$/ }).click();
    await expectSearch(page, 'page=3');
    await expectQuery(mock, { page: '3' });
    await expect(rows(page)).toHaveCount(20);
    await expect(rows(page).first()).toContainText('A101');
    await pagination.getByRole('button', { name: /page 1$/ }).click();
    await expectSearch(page, '');
    await expect(rows(page).first()).toContainText('A001');
  });

  test('条件を変えると、ページは1に戻る', async ({ page }) => {
    const mock = await openList(page, manyItems(120), { path: '/equipment?page=2' });
    await expectQuery(mock, { page: '2' });
    await openFilters(page);
    await page.getByRole('combobox', { name: '貸出状態' }).click();
    await page.getByRole('option', { name: '貸出中' }).click();
    await expectSearch(page, 'loanStatus=LENT');
    await expectQuery(mock, { loanStatus: 'LENT', page: '1' });
  });

  test('範囲外のページ（?page=99）は、最後のページに直して読み直す（エラー画面にしない）', async ({ page }) => {
    const mock = await openList(page, manyItems(120), { path: '/equipment?page=99' });
    await expectSearch(page, 'page=3');
    await expectQuery(mock, { page: '3' });
    await expect(rows(page)).toHaveCount(20);
    await expect(page.getByTestId('error-page')).toHaveCount(0);
  });
});

test.describe('S-07 備品一覧：探す条件', () => {
  test('キーワード：入力しただけでは読まない。Enter か「検索」で、前後の空白を取り除いて条件にし、URL に入る', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    const before = mock.queries.length;
    // 1文字ずつ入力しても読み直さない（Enter か「検索」を押したときの1回だけ）
    await keywordBox(page).pressSequentially('  lenovo  ');
    await keywordBox(page).press('Enter');
    await expectSearch(page, 'keyword=lenovo');
    await expectQuery(mock, { keyword: 'lenovo' });
    expect(mock.queries.length).toBe(before + 1);
    // 「検索」ボタンでも同じ
    await keywordBox(page).fill('EIZO');
    await page.getByRole('button', { name: '検索', exact: true }).click();
    await expectSearch(page, 'keyword=EIZO');
    await expectQuery(mock, { keyword: 'EIZO' });
  });

  test('キーワードを入れたまま、ほかの条件を変えても、書きかけの文字は欄に残り、条件には入らない', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    await keywordBox(page).fill('abc');
    await openFilters(page);
    await page.getByRole('combobox', { name: '確認' }).click();
    await page.getByRole('option', { name: '未確認' }).click();
    await expectQuery(mock, { confirm: 'UNCONFIRMED' });
    await expect(keywordBox(page)).toHaveValue('abc');
    await expectSearch(page, 'confirm=UNCONFIRMED');
  });

  test('種別：「すべて」と K-01 の種別の名前が選べ、選ぶとすぐ読み直す。「すべて」に戻すと条件から消える', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    await openFilters(page);
    await page.getByRole('combobox', { name: '種別' }).click();
    await expect(page.getByRole('option')).toHaveText(['すべて', 'PC', 'モニター']);
    await page.getByRole('option', { name: 'モニター' }).click();
    await expectSearch(page, 'categoryId=2');
    await expectQuery(mock, { categoryId: '2' });
    await page.getByRole('combobox', { name: '種別' }).click();
    await page.getByRole('option', { name: 'すべて' }).click();
    await expectSearch(page, '');
    await expectQuery(mock, {});
  });

  test('管理状態：最初は「管理中・不明」。「廃棄」を足すと3つ送る。最後の1つは外せない', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    await openFilters(page);
    const status = page.getByRole('combobox', { name: '管理状態' });
    await expect(status).toHaveText('管理中・不明');
    await status.click();
    await expect(page.getByRole('option')).toHaveText(['管理中', '廃棄', '不明']);
    await page.getByRole('option', { name: '廃棄' }).click();
    await page.keyboard.press('Escape');
    await expect(status).toHaveText('管理中・廃棄・不明');
    await expectSearch(page, 'status=MANAGED&status=DISPOSED&status=MISSING');
    await expectQuery(mock, { status: ['MANAGED', 'DISPOSED', 'MISSING'] });
    // 管理中と廃棄を外すと、不明だけ。さらに不明を外そうとしても、外れない
    await status.click();
    await page.getByRole('option', { name: '管理中' }).click();
    await page.getByRole('option', { name: '廃棄' }).click();
    await page.getByRole('option', { name: '不明' }).click();
    await page.keyboard.press('Escape');
    await expect(status).toHaveText('不明');
    await expectSearch(page, 'status=MISSING');
    await expectQuery(mock, { status: ['MISSING'] });
  });

  test('貸出状態と確認：選ぶとすぐ読み直し、送る値は 設計の表のとおり（保管中＝IN_STOCK、今月確認済み＝CONFIRMED）', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    await openFilters(page);
    await page.getByRole('combobox', { name: '貸出状態' }).click();
    await expect(page.getByRole('option')).toHaveText(['すべて', '保管中', '貸出中']);
    await page.getByRole('option', { name: '保管中' }).click();
    await expectQuery(mock, { loanStatus: 'IN_STOCK' });
    await page.getByRole('combobox', { name: '確認' }).click();
    await expect(page.getByRole('option')).toHaveText(['すべて', '今月確認済み', '未確認']);
    await page.getByRole('option', { name: '今月確認済み' }).click();
    await expectQuery(mock, { loanStatus: 'IN_STOCK', confirm: 'CONFIRMED' });
    await expectSearch(page, 'loanStatus=IN_STOCK&confirm=CONFIRMED');
  });

  test('よく使う絞り込み：「棚卸対象」「保管中で未確認」は、管理状態・貸出状態・確認だけを切り替え、キーワードと種別は変えない', async ({ page }) => {
    const mock = await openList(page, manyItems(3), { path: '/equipment?keyword=lenovo&categoryId=2&status=DISPOSED&page=1' });
    await openFilters(page);
    await page.getByRole('button', { name: '棚卸対象' }).click();
    await expectQuery(mock, { keyword: 'lenovo', categoryId: '2', status: ['MANAGED', 'MISSING'], loanStatus: 'ALL', confirm: 'UNCONFIRMED' });
    await page.getByRole('button', { name: '保管中で未確認' }).click();
    await expectQuery(mock, { keyword: 'lenovo', categoryId: '2', status: ['MANAGED'], loanStatus: 'IN_STOCK', confirm: 'UNCONFIRMED' });
    await expectSearch(page, 'keyword=lenovo&categoryId=2&status=MANAGED&loanStatus=IN_STOCK&confirm=UNCONFIRMED');
    await expect(page.getByRole('combobox', { name: '管理状態' })).toHaveText('管理中');
  });

  test('条件をクリア：キーワードも含めて、すべて最初の値に戻り、URL から条件が消える', async ({ page }) => {
    const mock = await openList(page, manyItems(120), {
      path: '/equipment?keyword=lenovo&categoryId=1&status=DISPOSED&loanStatus=LENT&confirm=CONFIRMED&sort=lastConfirmedOn,desc&page=2',
    });
    await expect(keywordBox(page)).toHaveValue('lenovo');
    await openFilters(page);
    await page.getByRole('button', { name: '条件をクリア' }).click();
    await expectSearch(page, '');
    await expectQuery(mock, {});
    await expect(keywordBox(page)).toHaveValue('');
    await expect(page.getByRole('combobox', { name: '種別' })).toHaveText('すべて');
    await expect(page.getByRole('combobox', { name: '管理状態' })).toHaveText('管理中・不明');
    await expect(page.getByRole('combobox', { name: '貸出状態' })).toHaveText('すべて');
    await expect(page.getByRole('combobox', { name: '確認' })).toHaveText('すべて');
  });

  test('並べ替え（PC）：列の見出しを押す。別の列なら昇順、同じ列なら昇順と降順の入れ替え', async ({ page }) => {
    test.skip(isMobile(), '列の見出しは PC の表');
    const mock = await openList(page, manyItems(3));
    await page.getByRole('button', { name: '管理番号', exact: true }).click();
    await expectSearch(page, 'sort=managementNo,desc');
    await expectQuery(mock, { sort: 'managementNo,desc' });
    await page.getByRole('button', { name: '管理番号', exact: true }).click();
    await expectSearch(page, '');
    await expectQuery(mock, {});
    await page.getByRole('button', { name: '最終確認日', exact: true }).click();
    await expectQuery(mock, { sort: 'lastConfirmedOn' });
    await page.getByRole('button', { name: '最終確認日', exact: true }).click();
    await expectQuery(mock, { sort: 'lastConfirmedOn,desc' });
    await page.getByRole('button', { name: '管理番号', exact: true }).click();
    await expectQuery(mock, { sort: 'managementNo' });
  });

  test('並べ替え（スマートフォン）：並べ替えの操作は出さない。URL に sort があれば、その並びで読む', async ({ page }) => {
    test.skip(!isMobile(), 'スマートフォンの表示');
    const mock = await openList(page, manyItems(3), { path: '/equipment?sort=lastConfirmedOn,desc' });
    await expectQuery(mock, { sort: 'lastConfirmedOn,desc' });
    await expect(page.getByRole('button', { name: '管理番号', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '最終確認日', exact: true })).toHaveCount(0);
  });
});

test.describe('S-07 備品一覧：URL（戻る・開き直し・決まった値でない条件）', () => {
  test('URL の条件で開く：読む条件・各入力欄の値が、URL のとおりになる', async ({ page }) => {
    const mock = await openList(page, manyItems(120), {
      path: '/equipment?keyword=abc&categoryId=2&status=DISPOSED&loanStatus=LENT&confirm=UNCONFIRMED&sort=lastConfirmedOn,desc&page=2',
    });
    await expectQuery(mock, {
      keyword: 'abc', categoryId: '2', status: ['DISPOSED'], loanStatus: 'LENT', confirm: 'UNCONFIRMED', sort: 'lastConfirmedOn,desc', page: '2',
    });
    await expect(keywordBox(page)).toHaveValue('abc');
    await openFilters(page);
    await expect(page.getByRole('combobox', { name: '種別' })).toHaveText('モニター');
    await expect(page.getByRole('combobox', { name: '管理状態' })).toHaveText('廃棄');
    await expect(page.getByRole('combobox', { name: '貸出状態' })).toHaveText('貸出中');
    await expect(page.getByRole('combobox', { name: '確認' })).toHaveText('未確認');
  });

  test('決まった値でない条件（?sort=abc&page=0&loanStatus=X&status=&categoryId=abc）は、最初の値として扱い、URL からも消す。C-01 に 400 を出させない', async ({ page }) => {
    const mock = await openList(page, manyItems(3), { path: '/equipment?sort=abc&page=0&loanStatus=X&status=&categoryId=abc' });
    await expectSearch(page, '');
    await expectQuery(mock, {});
    await expect(page.getByTestId('error-page')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(3);
  });

  test('種別の ID が選択肢にない（?categoryId=999）：C-01 にその ID を送らず、「すべて」にして URL から消す', async ({ page }) => {
    const mock = await openList(page, manyItems(3), { path: '/equipment?categoryId=999' });
    await expectSearch(page, '');
    await expect.poll(() => mock.queries.length).toBeGreaterThan(0);
    expect(mock.queries.every((q) => !q.has('categoryId'))).toBe(true);
    await openFilters(page);
    await expect(page.getByRole('combobox', { name: '種別' })).toHaveText('すべて');
  });

  test('ブラウザの「戻る」「進む」で、前の条件に戻り、同じ条件で読み直す（キーワード欄も合う）', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    await keywordBox(page).fill('abc');
    await keywordBox(page).press('Enter');
    await expectSearch(page, 'keyword=abc');
    await openFilters(page);
    await page.getByRole('combobox', { name: '貸出状態' }).click();
    await page.getByRole('option', { name: '貸出中' }).click();
    await expectSearch(page, 'keyword=abc&loanStatus=LENT');
    await page.goBack();
    await expectSearch(page, 'keyword=abc');
    await expectQuery(mock, { keyword: 'abc' });
    await page.goBack();
    await expectSearch(page, '');
    await expectQuery(mock, {});
    await expect(keywordBox(page)).toHaveValue('');
    await page.goForward();
    await expectSearch(page, 'keyword=abc');
    await expect(keywordBox(page)).toHaveValue('abc');
  });

  test('行を押して S-08 に移り、「戻る」で戻ると、探す条件・ページが元のまま', async ({ page }) => {
    const mock = await openList(page, manyItems(120), { path: '/equipment?keyword=lenovo&page=2' });
    await rowOf(page, 'A051').getByText('A051').click();
    await expect(page).toHaveURL('/equipment/151');
    await page.goBack();
    await expectSearch(page, 'keyword=lenovo&page=2');
    await expectQuery(mock, { keyword: 'lenovo', page: '2' });
    await expect(rowOf(page, 'A051')).toBeVisible();
  });
});

test.describe('S-07 備品一覧：行を押す・権限による出し分け', () => {
  test('行（カード）を押すと S-08（/equipment/{id}）に移る', async ({ page }) => {
    // S-08 ができるまでは、移った先に「ページが見つかりません。」が出る。S-08 の実装のときに、移った先の中身を確かめる
    await openList(page, [item(1)]);
    await rowOf(page, 'A001').getByText('A001').click();
    await expect(page).toHaveURL('/equipment/101');
  });

  test('一般社員：行を押すと S-08 に移れる。「確認した」「確認済み」「＋ 新規登録」・操作の列は出ない', async ({ page }) => {
    await openList(page, [item(1), item(2, { confirmedThisMonth: true })], { user: 'ippan' });
    await expect(page.getByRole('button', { name: /確認した|確認済み|＋ 新規登録/ })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(0);
    await rowOf(page, 'A001').getByText('A001').click();
    await expect(page).toHaveURL('/equipment/101');
  });

  test('「最終確認日を更新する（すべて）」（CONFIRM_ALL）を持たない人には、「確認した」「確認済み」と、操作の列を出さない', async ({ page }) => {
    await loginAs(page, 'soumu');
    await withoutPermissions(page, ['CONFIRM_ALL']);
    await mockApis(page, [item(1), item(2, { confirmedThisMonth: true })]);
    await page.goto('/equipment');
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByRole('button', { name: /確認した|確認済み/, exact: false })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '＋ 新規登録' })).toBeVisible();
  });

  test('「備品を登録する」（EQUIPMENT_CREATE）を持たない人には、「＋ 新規登録」を出さない', async ({ page }) => {
    await loginAs(page, 'soumu');
    await withoutPermissions(page, ['EQUIPMENT_CREATE']);
    await mockApis(page, [item(1)]);
    await page.goto('/equipment');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: '＋ 新規登録' })).toHaveCount(0);
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeVisible();
  });

  test('「確認した」は、管理中で未確認の行にだけ出る。今月確認済みは押せない「確認済み」。廃棄・不明の行には、どちらも出ない', async ({ page }) => {
    await openList(page, [
      item(1),
      item(2, { confirmedThisMonth: true }),
      item(3, { status: 'MISSING' }),
      item(4, { status: 'DISPOSED' }),
    ]);
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeEnabled();
    await expect(rowOf(page, 'A002').getByRole('button', { name: '確認済み', exact: true })).toBeDisabled();
    await expect(rowOf(page, 'A002').getByRole('button', { name: '確認した', exact: true })).toHaveCount(0);
    for (const no of ['A003', 'A004']) {
      await expect(rowOf(page, no).getByRole('button', { name: /^確認した$|^確認済み$/ })).toHaveCount(0);
    }
  });

  test('行の中のボタン（「確認した」「確認済み」）を押しても、S-08 に移らない（押せない「確認済み」を押しても同じ）', async ({ page }) => {
    const mock = await openList(page, [item(1), item(2, { confirmedThisMonth: true })]);
    // 押せない「確認済み」を押しても（下の行に押した扱いが届いても）、移らない
    await rowOf(page, 'A002').getByRole('button', { name: '確認済み', exact: true }).click({ force: true });
    await expectSearch(page, '');
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectSuccess(page, '確認しました（A001）');
    await expectSearch(page, '');
    expect(mock.confirmedIds).toEqual([101]);
  });
});

test.describe('S-07 備品一覧：確認した（C-06）', () => {
  test('成功：C-06 を呼び、緑の帯「確認しました（A001）」。その行だけが「確認済み」と新しい最終確認日になり、一覧は読み直さない・件数は変わらない', async ({ page }) => {
    const mock = await openList(page, [item(1), item(2)]);
    const reads = mock.queries.length;
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectSuccess(page, '確認しました（A001）');
    expect(mock.confirmedIds).toEqual([101]);
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認済み', exact: true })).toBeDisabled();
    await expect(rowOf(page, 'A001').getByTestId('last-confirmed')).toContainText('2026/11/29');
    await expect(rowOf(page, 'A002').getByRole('button', { name: '確認した', exact: true })).toBeEnabled();
    await expect(page.getByTestId('equipment-count')).toHaveText('2件');
    await expectNoExtraRead(page, mock, reads);
  });

  test('「確認＝未確認」で絞っていても、確認した行はそのまま残り、「確認済み」になる（行は動かない）', async ({ page }) => {
    await openList(page, [item(1), item(2)], { path: '/equipment?confirm=UNCONFIRMED' });
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectSuccess(page, '確認しました（A001）');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).first()).toContainText('A001');
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認済み', exact: true })).toBeDisabled();
  });

  test('送っている間は、すべての行の「確認した」が押せない。終わると、ほかの行は押せる', async ({ page }) => {
    const mock = await openList(page, [item(1), item(2)]);
    const g = gate();
    mock.confirmGate = g.promise;
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeDisabled();
    await expect(rowOf(page, 'A002').getByRole('button', { name: '確認した', exact: true })).toBeDisabled();
    g.release();
    await expectSuccess(page, '確認しました（A001）');
    await expect(rowOf(page, 'A002').getByRole('button', { name: '確認した', exact: true })).toBeEnabled();
    expect(mock.confirmedIds).toEqual([101]);
  });

  test('押す前に、前の帯を消す', async ({ page }) => {
    const mock = await openList(page, [item(1), item(2)]);
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectSuccess(page, '確認しました（A001）');
    const g = gate();
    mock.confirmGate = g.promise;
    await rowOf(page, 'A002').getByRole('button', { name: '確認した', exact: true }).click();
    await expect(bar(page)).toHaveCount(0);
    g.release();
    await expectSuccess(page, '確認しました（A002）');
  });

  test('400（管理中でなくなった）：赤の帯にサーバーの文。一覧を最新にする（C-01 を読み直す）', async ({ page }) => {
    const mock = await openList(page, [item(1)]);
    const reads = mock.queries.length;
    mock.confirmReply = { status: 400, message: '管理中の備品だけ確認できます' };
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectError(page, '管理中の備品だけ確認できます');
    await expect.poll(() => mock.queries.length).toBe(reads + 1);
    await expect(rows(page)).toHaveCount(1);
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeEnabled();
  });

  test('404（備品がない）：赤の帯「対象が見つかりません。」。一覧を最新にする', async ({ page }) => {
    const mock = await openList(page, [item(1)]);
    const reads = mock.queries.length;
    mock.confirmReply = { status: 404, message: '対象が見つかりません。' };
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectError(page, '対象が見つかりません。');
    await expect.poll(() => mock.queries.length).toBe(reads + 1);
  });

  test('403（権限を外された）：赤の帯「この操作を行う権限がありません。」。一覧はそのまま（読み直さない）', async ({ page }) => {
    const mock = await openList(page, [item(1)]);
    const reads = mock.queries.length;
    mock.confirmReply = { status: 403, message: 'この操作を行う権限がありません。' };
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectError(page, 'この操作を行う権限がありません。');
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeEnabled();
    await expectNoExtraRead(page, mock, reads);
  });

  test('500：赤の帯「問題が発生しました。…」。一覧はそのまま', async ({ page }) => {
    const mock = await openList(page, [item(1)]);
    const reads = mock.queries.length;
    mock.confirmReply = { status: 500, message: SYSTEM_ERROR };
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectError(page, SYSTEM_ERROR);
    await expectNoExtraRead(page, mock, reads);
  });

  test('つながらない：赤の帯「問題が発生しました。…」。一覧はそのまま。もう一度押せる', async ({ page }) => {
    const mock = await openList(page, [item(1)]);
    mock.networkDown = true;
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expectError(page, SYSTEM_ERROR);
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeEnabled();
  });

  test('送っている間に探す条件を変えたら、返ってきた1件では行を差し替えない（読み直した一覧を使う）。緑の帯は出る', async ({ page }) => {
    const mock = await openList(page, [item(1), item(2)]);
    const g = gate();
    mock.confirmGate = g.promise;
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    // 送っている間に、条件を変えて読み直す（読み直した一覧では、A001 はまだ未確認）
    await openFilters(page);
    await page.getByRole('combobox', { name: '確認' }).click();
    await page.getByRole('option', { name: '未確認' }).click();
    await expectQuery(mock, { confirm: 'UNCONFIRMED' });
    await expect(rows(page)).toHaveCount(2);
    g.release();
    await expectSuccess(page, '確認しました（A001）');
    // 条件が変わっているので、返事の行は差し替えない
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true })).toBeVisible();
    await expect(rowOf(page, 'A001').getByRole('button', { name: '確認済み', exact: true })).toHaveCount(0);
  });
});

test.describe('S-07 備品一覧：読み込みの失敗（S-19）', () => {
  const failures: { status: number; text: string }[] = [
    { status: 403, text: 'このページを見る権限がありません。' },
    { status: 404, text: 'ページが見つかりません。' },
    { status: 500, text: SYSTEM_ERROR },
  ];

  for (const { status, text } of failures) {
    test(`一覧（C-01）の読み込みが ${status} で失敗：S-19「${text}」が出る`, async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, manyItems(2));
      mock.listReply = { status, message: 'x' };
      await page.goto('/equipment');
      await expect(page.getByTestId('error-page')).toHaveText(text);
      await expect(page.getByRole('link', { name: '最初の画面へ' })).toBeVisible();
      await expect(rows(page)).toHaveCount(0);
    });
  }

  test('種別（K-01）の読み込みが失敗：S-19 が出る', async ({ page }) => {
    await loginAs(page, 'soumu');
    const mock = await mockApis(page, manyItems(2));
    mock.categoriesReply = { status: 500, message: 'x' };
    await page.goto('/equipment');
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
  });

  test('条件を変えたあとの読み込みが失敗：S-19 が出る', async ({ page }) => {
    const mock = await openList(page, manyItems(2));
    mock.listReply = { status: 500, message: 'x' };
    await keywordBox(page).fill('abc');
    await keywordBox(page).press('Enter');
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
  });
});

test.describe('S-07 備品一覧：スマートフォンの画面', () => {
  test('スマートフォン：キーワード欄と「検索」はいつも出し、種別・管理状態などは「絞り込み」で開け閉めする（最初は閉じている）', async ({ page }) => {
    test.skip(!isMobile(), 'スマートフォンの表示');
    const mock = await openList(page, manyItems(2));
    await expect(keywordBox(page)).toBeVisible();
    await expect(page.getByRole('button', { name: '検索', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: '種別' })).not.toBeVisible();
    await expect(page.getByRole('button', { name: '棚卸対象' })).not.toBeVisible();
    const reads = mock.queries.length;
    await page.getByRole('button', { name: /^絞り込み/ }).click();
    await expect(page.getByRole('combobox', { name: '種別' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: '管理状態' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: '貸出状態' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: '確認' })).toBeVisible();
    await expect(page.getByRole('button', { name: '棚卸対象' })).toBeVisible();
    await expect(page.getByRole('button', { name: '保管中で未確認' })).toBeVisible();
    await expect(page.getByRole('button', { name: '条件をクリア' })).toBeVisible();
    await page.getByRole('button', { name: /^絞り込み/ }).click();
    await expect(page.getByRole('combobox', { name: '種別' })).not.toBeVisible();
    // 開け閉めだけでは、一覧を読み直さず、URL も変えない
    await expectSearch(page, '');
    await expectNoExtraRead(page, mock, reads);
  });

  test('PC：探す条件はいつも出していて、「絞り込み」のボタンは出ない', async ({ page }) => {
    test.skip(isMobile(), 'PC の表示');
    await openList(page, manyItems(2));
    await expect(page.getByRole('button', { name: /^絞り込み/ })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: '種別' })).toBeVisible();
    await expect(page.getByRole('button', { name: '棚卸対象' })).toBeVisible();
  });

  test('横にスクロールしなくても使える（長い管理番号・モデル名でも）', async ({ page }) => {
    await openList(page, [
      item(1, { managementNo: 'A'.repeat(40), model: 'ThinkPad-X1-Carbon-Gen-11-Extra-Long-Model-Name-0123456789' }),
      item(2),
    ]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('スマートフォン：ボタンの高さは 44px 以上（「検索」「絞り込み」「棚卸対象」など「確認した」）', async ({ page }) => {
    test.skip(!isMobile(), 'スマートフォンの表示');
    await openList(page, [item(1)]);
    await openFilters(page);
    const buttons = [
      page.getByRole('button', { name: '検索', exact: true }),
      page.getByRole('button', { name: /^絞り込み/ }),
      page.getByRole('button', { name: '棚卸対象' }),
      page.getByRole('button', { name: '保管中で未確認' }),
      page.getByRole('button', { name: '条件をクリア' }),
      page.getByRole('button', { name: '確認した', exact: true }),
    ];
    for (const button of buttons) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('S-07 備品一覧：そのほかの確かめ', () => {
  test('「確認した」の途中でログインが切れた（401）：ログイン画面に移る', async ({ page }) => {
    const mock = await openList(page, [item(1)]);
    mock.confirmReply = { status: 401, message: 'ログインしてください。' };
    await rowOf(page, 'A001').getByRole('button', { name: '確認した', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('ページを切り替えると、画面の上までスクロールする', async ({ page }) => {
    const mock = await openList(page, manyItems(120));
    const pagination = paginationOf(page);
    await pagination.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await pagination.getByRole('button', { name: /page 2$/ }).click();
    await expectQuery(mock, { page: '2' });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('並べ替え（PC）：並べ替えると、ページは1に戻る', async ({ page }) => {
    test.skip(isMobile(), '列の見出しは PC の表');
    const mock = await openList(page, manyItems(120), { path: '/equipment?page=2' });
    await expectQuery(mock, { page: '2' });
    await page.getByRole('button', { name: '最終確認日', exact: true }).click();
    await expectQuery(mock, { sort: 'lastConfirmedOn', page: '1' });
    await expectSearch(page, 'sort=lastConfirmedOn');
  });

  test('探す条件を変えたあとの読み直しの間も、読み込み中の印が出て、件数と一覧は隠れる。探す条件は出したまま', async ({ page }) => {
    const mock = await openList(page, manyItems(3));
    const g = gate();
    mock.listGate = g.promise;
    await keywordBox(page).fill('abc');
    await keywordBox(page).press('Enter');
    await expect(page.getByTestId('equipment-loading')).toBeVisible();
    await expect(page.getByTestId('equipment-count')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(keywordBox(page)).toBeVisible();
    g.release();
    await expect(page.getByTestId('equipment-count')).toHaveText('3件');
    await expect(page.getByTestId('equipment-loading')).toHaveCount(0);
  });

  test('PC：ボタンの高さも 44px 以上（「検索」「棚卸対象」「条件をクリア」「確認した」）', async ({ page }) => {
    test.skip(isMobile(), 'スマートフォンは別のテストで確かめる');
    await openList(page, [item(1)]);
    const buttons = [
      page.getByRole('button', { name: '検索', exact: true }),
      page.getByRole('button', { name: '棚卸対象' }),
      page.getByRole('button', { name: '保管中で未確認' }),
      page.getByRole('button', { name: '条件をクリア' }),
      page.getByRole('button', { name: '確認した', exact: true }),
    ];
    for (const button of buttons) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});
