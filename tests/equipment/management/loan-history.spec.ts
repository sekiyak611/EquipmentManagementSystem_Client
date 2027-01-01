// S-10 貸出履歴の画面のテスト（画面設計 13章、詳細設計 equipment/management/S-10_貸出履歴.md、テスト方針 5章）。
// 期待する結果は、実装ではなく、画面設計 13章と S-10 の詳細設計（3章の項目、4章の入力チェック、5章の操作、6章の状態、7章の送る値、8章の移り方、9章のメッセージ、10章の判断）から決めた。
//
// 画面の大きさ：S-10 は、スマートフォン優先の画面ではない（画面一覧 7章、詳細設計 1章・10章 No.4）ので、動きのテストは PC の大きさだけで動かす。
// ただし、詳細設計 2.3 で決めたスマートフォンの見え方（画面全体は横にスクロールしない、表だけを横にスクロールする、探す条件は縦に並べる、
// ダイアログは1列に縦に並べる、ボタンの高さは 44px 以上）は、「画面の大きさ」の組で、スマートフォンと PC の両方で確かめる
// （詳細設計 10章 No.23。スマートフォンの大きさでも確かめることは、2026-12-20 に人が決めた）。
//
// 本物の Server と本物のログインで確かめるもの：ログイン、権限項目（総務・一般社員）、K-01（CSRF の合言葉）。
// 貸出履歴の API（D-01・D-02・D-03）と借用者の候補（G-07）は、page.route で差し替える（S-08 のテストと同じ考え方）。
// 理由：決まった一覧（0件・多ページ・削除済みの備品・返却予定日の超過など）と、失敗（404・409・503 など）を、本物の Server では作りにくく、
// 本物の履歴を作って消すと、ほかのテストの前提（データ）が崩れるため。Server 側の動きは、Server の単体テスト（D-01〜D-03）が確かめている。
// 画面から API への送り方（探す条件・送る値）は、差し替えた API が受け取った値で確かめる。
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

// ---- 画面設計 13章・メッセージ一覧 3章の文（一字も変えずに写したもの） ----
const MSG = {
  noBorrower: '借用者を選んでください', // E00023
  lentOnInvalid: '貸出日は今日以前の日付を入力してください', // E00024
  dueOnInvalid: '返却予定日は貸出日以降の日付を入力してください', // E00026
  returnedOnInvalid: '返却日は今日以前の日付を入力してください', // E00027
  returnedOnBeforeLent: '返却日は貸出日以降にしてください', // E00041
  memoTooLong: 'メモは200文字以内で入力してください', // E00014
  lentRange: '貸出日の終わりは、始まり以降の日付を入力してください', // E00097
  notLatest: 'この履歴より新しい履歴があるため、返却日は空にできません', // E00042
  equipmentDeleted: '削除された備品の履歴は、返却日を空にできません', // E00098
  overlap: '同じ備品の別の履歴（2026/10/05〜2026/10/20）と期間が重なっています', // E00043
  edited: (no: string) => `修正しました（${no}）`, // M-079
  cancelled: (no: string) => `取り消しました（${no}）`, // M-071
  cancelConfirm: 'この履歴を取り消します。誤って登録した履歴だけを取り消してください。', // M-070
  forbidden: 'この操作を行う権限がありません。',
  notFound: '対象が見つかりません。',
  changedByOther: 'ほかの人が先にこの履歴を更新しました。画面を開き直して、最新の内容を確かめてください。', // E00044
  busy: 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。',
  system: '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。',
};
const ERROR_PAGE = {
  forbidden: 'このページを見る権限がありません。',
  systemError: MSG.system,
};

type Reply = { status: number; message: string; errors?: { field: string; message: string }[] };
type Item = {
  id: number;
  equipmentId: number;
  equipmentDeleted: boolean;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  userId: number;
  borrowerName: string;
  lentOn: string;
  dueOn: string | null;
  returnedOn: string | null;
  memo: string | null;
  overdue: boolean;
  registeredBy: 'SELF' | 'ADMIN';
  version: number;
};
type ListData = { items: Item[]; page: number; size: number; totalCount: number; totalPages: number };
type User = { id: number; name: string; email: string };

/** 画面設計の絵の1行目：貸出中（返却日なし）。返却予定日を過ぎている */
function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 11,
    equipmentId: 101,
    equipmentDeleted: false,
    managementNo: 'E012',
    categoryName: 'モニター',
    maker: 'EIZO',
    model: 'EV2485',
    userId: 5,
    borrowerName: '山田太郎',
    lentOn: '2026-11-02',
    dueOn: '2026-11-30',
    returnedOn: null,
    memo: null,
    overdue: true,
    registeredBy: 'SELF',
    version: 3,
    ...overrides,
  };
}
/** 画面設計の絵の2行目：返却済み */
function returnedItem(overrides: Partial<Item> = {}): Item {
  return item({
    id: 12,
    equipmentId: 102,
    managementNo: 'A001',
    categoryName: 'PC',
    maker: 'Lenovo',
    model: 'X1',
    userId: 7,
    borrowerName: '佐藤次郎',
    lentOn: '2026-04-01',
    dueOn: null,
    returnedOn: '2026-09-28',
    memo: '傷',
    overdue: false,
    registeredBy: 'ADMIN',
    version: 1,
    ...overrides,
  });
}
/** n 件の履歴（id は 1000 から） */
function manyItems(n: number): Item[] {
  return Array.from({ length: n }, (_, i) => item({ id: 1000 + i, equipmentId: 2000 + i, managementNo: `M${String(i).padStart(3, '0')}`, overdue: false }));
}

const USERS: User[] = [
  { id: 5, name: '山田太郎', email: 'yamada@example.com' },
  { id: 6, name: '山本花子', email: 'yamamoto@example.com' },
  { id: 7, name: '佐藤次郎', email: 'sato@example.com' },
];
const USERS_BY_NAME = [...USERS].sort((a, b) => (a.name < b.name ? -1 : 1));
const userLabel = (u: User) => `${u.name}（${u.email}）`;

type Mock = {
  /** D-01 が返す履歴 */
  items: Item[];
  /** 入れると、items のかわりに、その返事を作る（ページごとに変える、などのとき） */
  listOverride: ((query: URLSearchParams) => ListData) | null;
  /** D-01 が受け取った探す条件（? の後ろの文字。呼ばれた順） */
  listQueries: string[];
  /** 画面を開いた直後の listQueries の数（開発用の画面は StrictMode で、開くときに D-01 を2回呼ぶため、読み直しの回数は、ここからの増えた数で数える） */
  base: number;
  /** 以降の D-01 の呼び出しに、順に使う返事（エラー）。null は、ふつうの返事。足りなくなったら、ふつうの返事 */
  listReplies: (Reply | null)[];
  /** 以降の D-01 の呼び出しに、順に使う門（開けるまで、返事を出さない） */
  listGates: Promise<void>[];
  /** D-02 */
  updateIds: string[];
  updateBodies: Record<string, unknown>[];
  updateReply: Reply | null;
  updateGate: Promise<void> | null;
  /** 成功したときに呼ぶ（次の D-01 の返事を変えるため） */
  onUpdated: (() => void) | null;
  /** D-03 */
  deleteIds: string[];
  deleteBodies: (string | null)[];
  deleteReply: Reply | null;
  deleteGate: Promise<void> | null;
  onDeleted: (() => void) | null;
  /** true なら、D-02・D-03 がつながらない */
  networkDown: boolean;
  /** G-07 */
  userKeywords: (string | null)[];
  userReply: Reply | null;
  /** S-08（C-02）が受け取った id */
  equipmentIds: string[];
};

const ok = (data: unknown) => ({ status: 200, message: '処理が正常に完了しました。', data, errors: null });
const fail = (reply: Reply) => ({ status: reply.status, message: reply.message, data: null, errors: reply.errors ?? null });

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

/** D-01・D-02・D-03・G-07 を差し替える。そのほか（A-03・K-01 など）は本物の Server に回す */
async function mockApis(page: Page, items: Item[]): Promise<Mock> {
  const mock: Mock = {
    items,
    listOverride: null,
    listQueries: [],
    base: 0,
    listReplies: [],
    listGates: [],
    updateIds: [],
    updateBodies: [],
    updateReply: null,
    updateGate: null,
    onUpdated: null,
    deleteIds: [],
    deleteBodies: [],
    deleteReply: null,
    deleteGate: null,
    onDeleted: null,
    networkDown: false,
    userKeywords: [],
    userReply: null,
    equipmentIds: [],
  };
  // D-01：/api/loans
  await page.route(/\/api\/loans(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    const query = new URL(route.request().url()).searchParams;
    mock.listQueries.push(query.toString());
    const reply = mock.listReplies.shift() ?? null;
    const held = mock.listGates.shift();
    if (held) {
      await held;
    }
    const data: ListData = mock.listOverride
      ? mock.listOverride(query)
      : {
          items: mock.items,
          page: Number(query.get('page') ?? '1'),
          size: 50,
          totalCount: mock.items.length,
          totalPages: mock.items.length === 0 ? 0 : 1,
        };
    await respond(route, reply, data);
  });
  // D-02（PUT）・D-03（DELETE）：/api/loans/{id}
  await page.route(/\/api\/loans\/\d+$/, async (route) => {
    const method = route.request().method();
    const id = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    if (method === 'PUT') {
      mock.updateIds.push(id);
      const body = route.request().postDataJSON() as Record<string, unknown>;
      mock.updateBodies.push(body);
      if (mock.networkDown) {
        await route.abort('failed');
        return;
      }
      await mock.updateGate;
      if (!mock.updateReply) {
        mock.onUpdated?.();
      }
      const target = mock.items.find((i) => String(i.id) === id) ?? item();
      await respond(route, mock.updateReply, {
        id: Number(id),
        equipmentId: target.equipmentId,
        managementNo: target.managementNo,
        userId: body.userId,
        borrowerName: USERS.find((u) => u.id === body.userId)?.name ?? target.borrowerName,
        lentOn: body.lentOn,
        dueOn: body.dueOn,
        returnedOn: body.returnedOn,
        memo: body.memo,
      });
      return;
    }
    if (method === 'DELETE') {
      mock.deleteIds.push(id);
      mock.deleteBodies.push(route.request().postData());
      if (mock.networkDown) {
        await route.abort('failed');
        return;
      }
      await mock.deleteGate;
      if (!mock.deleteReply) {
        mock.onDeleted?.();
      }
      await respond(route, mock.deleteReply, null);
      return;
    }
    await route.fulfill({ status: 405, body: '' });
  });
  // G-07（借用者の候補）
  await page.route(/\/api\/users\/options(\?.*)?$/, async (route) => {
    const keyword = new URL(route.request().url()).searchParams.get('keyword');
    mock.userKeywords.push(keyword);
    const list = USERS_BY_NAME.filter((u) => keyword === null || u.name.includes(keyword) || u.email.includes(keyword));
    await respond(route, mock.userReply, list);
  });
  // C-02（S-08 の備品の読み込み。管理番号のリンクで移った先。S-08 そのものは、ここでは確かめない）
  await page.route(/\/api\/equipment\/\d+(\?.*)?$/, async (route) => {
    mock.equipmentIds.push(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    await respond(route, { status: 404, message: MSG.notFound }, null);
  });
  return mock;
}

/** 日本時間の今日から plusDays 日あとの日付（「2026-12-14」の形） */
function japanDate(plusDays = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + plusDays * 24 * 60 * 60 * 1000));
}

const isMobile = () => test.info().project.name === 'smartphone';

// ---- 画面の部品 ----
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const bar = (page: Page) => page.getByTestId('message-bar');
const dialog = (page: Page) => page.getByRole('dialog');
const rows = (page: Page) => page.getByTestId('loan-history-row');
const rowOf = (page: Page, managementNo: string) => rows(page).filter({ hasText: managementNo });
const cellOf = (row: Locator, index: number) => row.getByRole('cell').nth(index);
const count = (page: Page) => page.getByTestId('loan-history-count');
const loading = (page: Page) => page.getByTestId('loan-history-loading');
const managementNoBox = (page: Page) => page.getByLabel('管理番号', { exact: true });
const borrowerBox = (page: Page) => page.getByLabel('借用者', { exact: true });
const lentFromBox = (page: Page) => page.getByLabel('貸出日', { exact: true });
const lentToBox = (page: Page) => page.getByLabel('貸出日（終わり）');
const statusBox = (page: Page) => page.getByRole('combobox', { name: '状態' });
const paginationOf = (page: Page) => page.getByRole('navigation', { name: 'pagination navigation' });
const dialogField = (dlg: Locator, label: string) => dlg.getByLabel(new RegExp(`^${label}\\s*\\*?$`));
const OVERDUE_RED = 'rgb(211, 47, 47)'; // MUI の error の色（画面設計 13章の赤字）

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

/** 画面のアドレスの ? の後ろ（「?returnStatus=LENT」の形。なければ空） */
const searchOf = (page: Page) => new URL(page.url()).search;
const expectSearch = (page: Page, expected: string) => expect.poll(() => searchOf(page)).toBe(expected);

/** 総務としてログインし、貸出履歴の API を差し替えて、S-10 を開く（一覧が出るまで待つ） */
async function open(
  page: Page,
  items: Item[] = [item(), returnedItem()],
  path = '/loans',
  prepare?: (mock: Mock) => void,
): Promise<Mock> {
  await loginAs(page, 'soumu');
  const mock = await mockApis(page, items);
  prepare?.(mock);
  await page.goto(path);
  await expect(heading(page)).toHaveText('貸出履歴');
  await expect(loading(page)).toHaveCount(0);
  mock.base = mock.listQueries.length;
  return mock;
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

/** 借用者の欄で、候補を探して選ぶ */
async function pickBorrower(page: Page, dlg: Locator, user: User, typed = user.name) {
  const input = dlg.getByLabel(/^借用者/);
  await input.fill('');
  await input.pressSequentially(typed);
  await page.getByRole('option', { name: userLabel(user), exact: true }).click();
  await expect(input).toHaveValue(userLabel(user));
}

/** 「修正」を押して、ダイアログを開く（rowNo は、その行の管理番号） */
async function openEdit(page: Page, rowNo = 'E012'): Promise<Locator> {
  await rowOf(page, rowNo).getByRole('button', { name: '修正', exact: true }).click();
  const dlg = dialog(page);
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('heading', { name: '貸出履歴の修正' })).toBeVisible();
  return dlg;
}
const saveButton = (dlg: Locator) => dlg.getByRole('button', { name: '保存する', exact: true });
const cancelButton = (dlg: Locator) => dlg.getByRole('button', { name: 'キャンセル', exact: true });

/** 「取り消し」を押して、確認のダイアログを開く */
async function openCancel(page: Page, rowNo = 'E012'): Promise<Locator> {
  await rowOf(page, rowNo).getByRole('button', { name: '取り消し', exact: true }).click();
  const dlg = dialog(page);
  await expect(dlg).toContainText(MSG.cancelConfirm);
  return dlg;
}

/**
 * 「読み直さない」ことの確かめ。読み直しが始まると、操作のボタンは押せなくなる（5章）ので、
 * 押せる状態に戻っていることを待ってから、届くはずの時間だけ待って、D-01 を呼んでいないことを見る。
 */
async function expectNotReloaded(page: Page, mock: Mock) {
  await expect(page.getByRole('button', { name: '検索', exact: true, includeHidden: true })).toBeEnabled();
  await page.waitForTimeout(300);
  expect(mock.listQueries.length - mock.base).toBe(0);
}
/** 読み直した（D-01 をもう1回呼んで、一覧が出た） */
async function expectReloaded(page: Page, mock: Mock, times = 1) {
  await expect.poll(() => mock.listQueries.length - mock.base).toBe(times);
  await expect(loading(page)).toHaveCount(0);
}

// 外枠の位置だけでは、中身のはみ出しが分からない。ダイアログ（見出し・ボタン）と、自分で横スクロールする本文の両方を確かめる
async function noContentOverflow(dlg: Locator) {
  for (const area of [dlg, dlg.locator('.MuiDialogContent-root')]) {
    expect(await area.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  }
}

const noOverflow = async (page: Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
};

// =====================================================================================
// PC の大きさ：動きのテスト
// =====================================================================================
test.describe('S-10 貸出履歴（PC）', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'S-10 は PC を前提にした画面（画面一覧 7章）。見え方は「画面の大きさ」の組で、両方の大きさで確かめる');
  });

  // ---------------------------------------------------------------------------------
  test.describe('一覧の表示（3章 No.10〜23、6章）', () => {
    test('見出し・件数・列の見出しと、1行の表示（貸出日・管理番号・種別・メーカー・モデル・借用者・返却予定日・返却日・メモ・登録した人・操作）', async ({ page }) => {
      await open(page);
      await expect(heading(page)).toHaveText('貸出履歴');
      await expect(count(page)).toHaveText('2件');
      const headers = page.getByRole('columnheader');
      await expect(headers).toHaveText([
        '貸出日',
        '管理番号',
        '種別',
        'メーカー・モデル',
        '借用者',
        '返却予定日',
        '返却日',
        'メモ',
        '登録した人',
        '操作',
      ]);
      await expect(rows(page)).toHaveCount(2);
      const first = rows(page).nth(0);
      await expect(cellOf(first, 0)).toHaveText('2026/11/02');
      await expect(cellOf(first, 1)).toHaveText('E012');
      await expect(cellOf(first, 2)).toHaveText('モニター');
      await expect(cellOf(first, 3)).toHaveText('EIZO EV2485');
      await expect(cellOf(first, 4)).toHaveText('山田太郎');
      await expect(cellOf(first, 5)).toHaveText('2026/11/30');
      await expect(cellOf(first, 6)).toHaveText('―');
      await expect(cellOf(first, 7)).toHaveText('―');
      await expect(cellOf(first, 8)).toHaveText('本人');
      await expect(first.getByRole('button', { name: '修正', exact: true })).toBeVisible();
      await expect(first.getByRole('button', { name: '取り消し', exact: true })).toBeVisible();
      const second = rows(page).nth(1);
      await expect(cellOf(second, 0)).toHaveText('2026/04/01');
      await expect(cellOf(second, 1)).toHaveText('A001');
      await expect(cellOf(second, 2)).toHaveText('PC');
      await expect(cellOf(second, 3)).toHaveText('Lenovo X1');
      await expect(cellOf(second, 4)).toHaveText('佐藤次郎');
      await expect(cellOf(second, 5)).toHaveText('―');
      await expect(cellOf(second, 6)).toHaveText('2026/09/28');
      await expect(cellOf(second, 7)).toHaveText('傷');
      await expect(cellOf(second, 8)).toHaveText('総務');
    });

    test('探す条件の最初の値：管理番号・借用者・貸出日は空、状態は「すべて」。D-01 は条件なしで読む', async ({ page }) => {
      const mock = await open(page);
      await expect(managementNoBox(page)).toHaveValue('');
      await expect(borrowerBox(page)).toHaveValue('');
      await expect(lentFromBox(page)).toHaveValue('');
      await expect(lentToBox(page)).toHaveValue('');
      await expect(statusBox(page)).toHaveText('すべて');
      await expect(button(page, '検索')).toBeVisible();
      await expect(button(page, '条件をクリア')).toBeVisible();
      expect(new Set(mock.listQueries)).toEqual(new Set(['']));
      expect(searchOf(page)).toBe('');
    });

    test('メーカー・モデル：片方だけならその方だけ、両方なければ「―」', async ({ page }) => {
      await open(page, [
        item({ id: 21, managementNo: 'B001', maker: 'EIZO', model: null }),
        item({ id: 22, managementNo: 'B002', maker: null, model: 'EV2485' }),
        item({ id: 23, managementNo: 'B003', maker: null, model: null }),
      ]);
      await expect(cellOf(rowOf(page, 'B001'), 3)).toHaveText('EIZO');
      await expect(cellOf(rowOf(page, 'B002'), 3)).toHaveText('EV2485');
      await expect(cellOf(rowOf(page, 'B003'), 3)).toHaveText('―');
    });

    test('登録した人：SELF は「本人」、ADMIN は「総務」', async ({ page }) => {
      await open(page, [item({ registeredBy: 'SELF' }), returnedItem({ registeredBy: 'ADMIN' })]);
      await expect(cellOf(rowOf(page, 'E012'), 8)).toHaveText('本人');
      await expect(cellOf(rowOf(page, 'A001'), 8)).toHaveText('総務');
    });

    test('返却予定日が赤字になるのは、overdue が true の行だけ', async ({ page }) => {
      await open(page, [item({ overdue: true }), item({ id: 13, managementNo: 'E013', overdue: false })]);
      await expect(cellOf(rowOf(page, 'E012'), 5)).toHaveCSS('color', OVERDUE_RED);
      await expect(cellOf(rowOf(page, 'E013'), 5)).not.toHaveCSS('color', OVERDUE_RED);
      // 赤字は返却予定日だけ（貸出日などは、ふつうの色）
      await expect(cellOf(rowOf(page, 'E012'), 0)).not.toHaveCSS('color', OVERDUE_RED);
    });

    test('管理番号：備品が削除済みでないときは S-08 へのリンク。削除済みのときは文字だけ（「修正」「取り消し」は出る）', async ({ page }) => {
      await open(page, [item({ equipmentDeleted: false }), returnedItem({ equipmentDeleted: true })]);
      const live = cellOf(rowOf(page, 'E012'), 1);
      await expect(live.getByRole('link', { name: 'E012' })).toHaveAttribute('href', '/equipment/101');
      const deleted = cellOf(rowOf(page, 'A001'), 1);
      await expect(deleted).toHaveText('A001');
      await expect(deleted.getByRole('link')).toHaveCount(0);
      await expect(rowOf(page, 'A001').getByRole('button', { name: '修正', exact: true })).toBeVisible();
      await expect(rowOf(page, 'A001').getByRole('button', { name: '取り消し', exact: true })).toBeVisible();
    });

    test('0件：「0件」と、列の見出しだけの表（文は足さない）', async ({ page }) => {
      await open(page, []);
      await expect(count(page)).toHaveText('0件');
      await expect(rows(page)).toHaveCount(0);
      await expect(page.getByRole('columnheader')).toHaveCount(10);
      await expect(paginationOf(page)).toHaveCount(0);
      await expect(page.getByTestId('error-page')).toHaveCount(0);
    });

    test('読み込み中は、読み込みの印が出て、件数と表は隠れる。探す条件の欄は出したまま', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, [item()]);
      const held = gate();
      mock.listGates.push(held.promise, held.promise);
      await page.goto('/loans');
      await expect(loading(page)).toBeVisible();
      await expect(count(page)).toHaveCount(0);
      await expect(page.getByTestId('loan-history-table')).toHaveCount(0);
      await expect(managementNoBox(page)).toBeVisible();
      held.release();
      await expect(count(page)).toHaveText('1件');
      await expect(loading(page)).toHaveCount(0);
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('権限・メニュー（1章、6章、8章 No.1）', () => {
    test('一般社員（LOAN_HISTORY_VIEW がない）：S-19（権限がない）が出て、D-01 は呼ばない', async ({ page }) => {
      await loginAs(page, 'ippan');
      const mock = await mockApis(page, [item()]);
      await page.goto('/loans');
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.forbidden);
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'forbidden');
      await expect(heading(page)).toHaveCount(0);
      expect(mock.listQueries).toEqual([]);
    });

    test('LOAN_MANAGE がない（LOAN_HISTORY_VIEW はある）：一覧は見られるが、「操作」の列（見出しも）と「修正」「取り消し」は出ない', async ({ page }) => {
      await loginAs(page, 'soumu');
      await withoutPermissions(page, ['LOAN_MANAGE']);
      await mockApis(page, [item(), returnedItem()]);
      await page.goto('/loans');
      await expect(count(page)).toHaveText('2件');
      await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(0);
      await expect(page.getByRole('columnheader')).toHaveCount(9);
      await expect(button(page, '修正')).toHaveCount(0);
      await expect(button(page, '取り消し')).toHaveCount(0);
      await expect(cellOf(rows(page).nth(0), 1)).toContainText('E012');
    });

    test('メニュー「貸出履歴」：総務には出て、押すと S-10（/loans）が開く（条件なし）', async ({ page }) => {
      await loginAs(page, 'soumu');
      await mockApis(page, [item()]);
      await page.getByTestId('header-menu').getByRole('link', { name: '貸出履歴' }).click();
      await expect(page).toHaveURL('/loans');
      await expect(heading(page)).toHaveText('貸出履歴');
      await expect(count(page)).toHaveText('1件');
    });

    test('メニュー「貸出履歴」：LOAN_HISTORY_VIEW がない一般社員には出ない', async ({ page }) => {
      await loginAs(page, 'ippan');
      await expect(page.getByTestId('header-menu')).toBeVisible();
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '貸出履歴' })).toHaveCount(0);
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('探す条件（5章 No.1〜5、6章、10章 No.1〜3・15）', () => {
    test('「検索」：管理番号・借用者（前後の空白を取り除く）・貸出日（期間）を条件にして、アドレスと D-01 に入れる。ページは 1 に戻る', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?page=1');
      await managementNoBox(page).fill('  E01  ');
      await borrowerBox(page).fill(' 山田 ');
      await lentFromBox(page).fill('2026-10-01');
      await lentToBox(page).fill('2026-11-30');
      // 「検索」を押すまでは、条件にしない
      expect(mock.listQueries.length - mock.base).toBe(0);
      await button(page, '検索').click();
      await expectSearch(page, '?managementNo=E01&borrower=%E5%B1%B1%E7%94%B0&lentFrom=2026-10-01&lentTo=2026-11-30');
      await expectReloaded(page, mock);
      expect(new URLSearchParams(mock.listQueries.at(-1)).get('managementNo')).toBe('E01');
      expect(new URLSearchParams(mock.listQueries.at(-1)).get('borrower')).toBe('山田');
      expect(new URLSearchParams(mock.listQueries.at(-1)).get('lentFrom')).toBe('2026-10-01');
      expect(new URLSearchParams(mock.listQueries.at(-1)).get('lentTo')).toBe('2026-11-30');
      expect(new URLSearchParams(mock.listQueries.at(-1)).has('page')).toBe(false);
    });

    test('管理番号・借用者・貸出日の欄で Enter を押しても、条件になる', async ({ page }) => {
      const mock = await open(page);
      await managementNoBox(page).fill('A001');
      await managementNoBox(page).press('Enter');
      await expectSearch(page, '?managementNo=A001');
      await expectReloaded(page, mock);
      await borrowerBox(page).fill('佐藤');
      await borrowerBox(page).press('Enter');
      await expectSearch(page, '?managementNo=A001&borrower=%E4%BD%90%E8%97%A4');
      await expectReloaded(page, mock, 2);
      await lentFromBox(page).fill('2026-04-01');
      await lentFromBox(page).press('Enter');
      await expectSearch(page, '?managementNo=A001&borrower=%E4%BD%90%E8%97%A4&lentFrom=2026-04-01');
      await expectReloaded(page, mock, 3);
    });

    test('状態を選ぶと、すぐ条件になり、読み直す（貸出中は LENT、返却済みは RETURNED、すべてはアドレスに書かない）。入力の途中の欄は、条件に入れない', async ({ page }) => {
      const mock = await open(page);
      await managementNoBox(page).fill('書きかけ');
      await statusBox(page).click();
      await expect(page.getByRole('option')).toHaveText(['すべて', '貸出中', '返却済み']);
      await page.getByRole('option', { name: '貸出中', exact: true }).click();
      await expectSearch(page, '?returnStatus=LENT');
      await expectReloaded(page, mock);
      expect(new URLSearchParams(mock.listQueries.at(-1)).get('returnStatus')).toBe('LENT');
      expect(new URLSearchParams(mock.listQueries.at(-1)).has('managementNo')).toBe(false);
      // 書きかけの文字は、欄に残る
      await expect(managementNoBox(page)).toHaveValue('書きかけ');
      await statusBox(page).click();
      await page.getByRole('option', { name: '返却済み', exact: true }).click();
      await expectSearch(page, '?returnStatus=RETURNED');
      await expectReloaded(page, mock, 2);
      await statusBox(page).click();
      await page.getByRole('option', { name: 'すべて', exact: true }).click();
      await expectSearch(page, '');
      await expectReloaded(page, mock, 3);
    });

    test('「条件をクリア」：すべての条件を最初の値に戻す（アドレスから消え、欄も空）。ページも 1 に戻る', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?managementNo=E012&borrower=%E5%B1%B1%E7%94%B0&lentFrom=2026-10-01&lentTo=2026-11-30&returnStatus=LENT&page=1');
      await expect(managementNoBox(page)).toHaveValue('E012');
      await expect(borrowerBox(page)).toHaveValue('山田');
      await expect(lentFromBox(page)).toHaveValue('2026-10-01');
      await expect(lentToBox(page)).toHaveValue('2026-11-30');
      await expect(statusBox(page)).toHaveText('貸出中');
      await button(page, '条件をクリア').click();
      await expectSearch(page, '');
      await expect(managementNoBox(page)).toHaveValue('');
      await expect(borrowerBox(page)).toHaveValue('');
      await expect(lentFromBox(page)).toHaveValue('');
      await expect(lentToBox(page)).toHaveValue('');
      await expect(statusBox(page)).toHaveText('すべて');
      await expectReloaded(page, mock);
      expect(mock.listQueries.at(-1)).toBe('');
    });

    test('S-08 の「すべての履歴を見る」から来たとき（/loans?managementNo=E012）：管理番号の欄にその値が入り、D-01 にも送る。「条件をクリア」で空になる', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?managementNo=E012');
      await expect(managementNoBox(page)).toHaveValue('E012');
      expect(new Set(mock.listQueries)).toEqual(new Set(['managementNo=E012']));
      await button(page, '条件をクリア').click();
      await expectSearch(page, '');
      await expect(managementNoBox(page)).toHaveValue('');
    });

    test('アドレスの条件が決まった値でないとき（状態・ページ・日付の誤り）：その条件だけ最初の値にして、アドレスからも消す。D-01 には送らない', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?returnStatus=X&page=0&lentFrom=abc&lentTo=2026-13-40&managementNo=E012');
      await expectSearch(page, '?managementNo=E012');
      expect(new Set(mock.listQueries)).toEqual(new Set(['managementNo=E012']));
      await expect(managementNoBox(page)).toHaveValue('E012');
      await expect(lentFromBox(page)).toHaveValue('');
      await expect(lentToBox(page)).toHaveValue('');
      await expect(statusBox(page)).toHaveText('すべて');
    });

    test('アドレスの管理番号・借用者が100文字を超えるとき：その条件を最初の値にする。ちょうど100文字は、そのまま使う', async ({ page }) => {
      const mock = await open(page, [item()], `/loans?managementNo=${'a'.repeat(101)}&borrower=${'b'.repeat(100)}`);
      await expectSearch(page, `?borrower=${'b'.repeat(100)}`);
      expect(new Set(mock.listQueries)).toEqual(new Set([`borrower=${'b'.repeat(100)}`]));
      await expect(managementNoBox(page)).toHaveValue('');
    });

    test('アドレスの貸出日の始めが終わりより後ろのとき：終わりだけを消す（D-01 の 400 を出さない）', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?lentFrom=2026-11-30&lentTo=2026-10-01');
      await expectSearch(page, '?lentFrom=2026-11-30');
      expect(new Set(mock.listQueries)).toEqual(new Set(['lentFrom=2026-11-30']));
      await expect(lentToBox(page)).toHaveValue('');
    });

    test('ページが10桁（9桁までの整数を超える）のとき：1 として読む（D-01 の int に収まらない数を送らない）', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?page=1234567890');
      await expectSearch(page, '');
      expect(new Set(mock.listQueries)).toEqual(new Set(['']));
    });

    test('貸出日の期間の始めが終わりより後ろ：「検索」を押しても読まず、終わりの欄の下に誤りの文が出る。直すと消える', async ({ page }) => {
      const mock = await open(page);
      await lentFromBox(page).fill('2026-11-30');
      await lentToBox(page).fill('2026-10-01');
      await button(page, '検索').click();
      await expect(page.getByText(MSG.lentRange)).toBeVisible();
      // 誤りの文は、終わりの欄のすぐ下に出る
      const endBox = await lentToBox(page).boundingBox();
      const messageBox = await page.getByText(MSG.lentRange).boundingBox();
      expect(messageBox!.y).toBeGreaterThanOrEqual(endBox!.y + endBox!.height - 1);
      expect(messageBox!.y).toBeLessThan(endBox!.y + endBox!.height + 30);
      expect(Math.abs(messageBox!.x - endBox!.x)).toBeLessThan(20);
      await expectNotReloaded(page, mock);
      expect(searchOf(page)).toBe('');
      // 貸出日の欄を直すと、誤りの文は消える
      await lentToBox(page).fill('2026-12-01');
      await expect(page.getByText(MSG.lentRange)).toHaveCount(0);
      await button(page, '検索').click();
      await expectSearch(page, '?lentFrom=2026-11-30&lentTo=2026-12-01');
      await expectReloaded(page, mock);
    });

    test('貸出日の期間の誤りの文は、始めの欄を直しても消える', async ({ page }) => {
      const mock = await open(page);
      await lentFromBox(page).fill('2026-11-30');
      await lentToBox(page).fill('2026-10-01');
      await button(page, '検索').click();
      await expect(page.getByText(MSG.lentRange)).toBeVisible();
      await lentFromBox(page).fill('2026-09-01');
      await expect(page.getByText(MSG.lentRange)).toHaveCount(0);
      await expectNotReloaded(page, mock);
    });

    test('貸出日の期間の誤りの文は、「条件をクリア」を押すと消える。始めと終わりが同じ日は、誤りにならない', async ({ page }) => {
      const mock = await open(page);
      await lentFromBox(page).fill('2026-11-30');
      await lentToBox(page).fill('2026-10-01');
      await button(page, '検索').click();
      await expect(page.getByText(MSG.lentRange)).toBeVisible();
      await button(page, '条件をクリア').click();
      await expect(page.getByText(MSG.lentRange)).toHaveCount(0);
      await expect(lentFromBox(page)).toHaveValue('');
      await lentFromBox(page).fill('2026-11-30');
      await lentToBox(page).fill('2026-11-30');
      await button(page, '検索').click();
      await expectSearch(page, '?lentFrom=2026-11-30&lentTo=2026-11-30');
      await expect(page.getByText(MSG.lentRange)).toHaveCount(0);
      await expectReloaded(page, mock);
    });

    test('貸出日の入力欄の min・max に、相手の値が入る（始めの max は終わり、終わりの min は始め）', async ({ page }) => {
      await open(page);
      await lentFromBox(page).fill('2026-10-01');
      await lentToBox(page).fill('2026-11-30');
      await expect(lentFromBox(page)).toHaveAttribute('max', '2026-11-30');
      await expect(lentToBox(page)).toHaveAttribute('min', '2026-10-01');
    });

    test('貸出日を途中までしか入れていない（日付として読めない）：条件にしない（文は出さない）', async ({ page }) => {
      const mock = await open(page);
      await lentFromBox(page).focus();
      await page.keyboard.type('12');
      expect(await lentFromBox(page).evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);
      await button(page, '検索').click();
      await expectSearch(page, '');
      await expect(page.getByText(MSG.lentRange)).toHaveCount(0);
      // 条件にしないので、読み直さない（D-01 を呼ばない）
      await expectNotReloaded(page, mock);
    });

    test('管理番号・借用者の欄は、100文字までしか入れられない', async ({ page }) => {
      await open(page);
      await managementNoBox(page).fill('a'.repeat(101));
      await expect(managementNoBox(page)).toHaveValue('a'.repeat(100));
      await borrowerBox(page).fill('b'.repeat(101));
      await expect(borrowerBox(page)).toHaveValue('b'.repeat(100));
    });

    test('ブラウザの「戻る」：検索で積んだ履歴に戻ると、アドレスと欄が前の条件になり、読み直す。「進む」も同じ', async ({ page }) => {
      const mock = await open(page);
      await managementNoBox(page).fill('A001');
      await button(page, '検索').click();
      await expectSearch(page, '?managementNo=A001');
      await expectReloaded(page, mock);
      await page.goBack();
      await expectSearch(page, '');
      await expect(managementNoBox(page)).toHaveValue('');
      await expectReloaded(page, mock, 2);
      await page.goForward();
      await expectSearch(page, '?managementNo=A001');
      await expect(managementNoBox(page)).toHaveValue('A001');
      await expectReloaded(page, mock, 3);
    });

    test('読み直しの間（条件を変えたあと）：読み込みの印が出て、件数と表は隠れる。探す条件は出したまま', async ({ page }) => {
      const mock = await open(page);
      const held = gate();
      mock.listGates.push(held.promise);
      await managementNoBox(page).fill('A001');
      await button(page, '検索').click();
      await expect(loading(page)).toBeVisible();
      await expect(count(page)).toHaveCount(0);
      await expect(page.getByTestId('loan-history-table')).toHaveCount(0);
      await expect(managementNoBox(page)).toHaveValue('A001');
      held.release();
      await expect(count(page)).toHaveText('2件');
      await expect(button(page, '検索')).toBeEnabled();
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('ページの切り替え（5章 No.5、6章、10章 No.14）', () => {
    /** 全部で 120 件（50 件ずつ。3 ページ） */
    const threePages = (q: URLSearchParams): ListData => {
      const p = Number(q.get('page') ?? '1');
      return { items: manyItems(50), page: p, size: 50, totalCount: 120, totalPages: 3 };
    };

    test('1 ページだけ（totalPages が 1）なら、ページの切り替えは出ない', async ({ page }) => {
      await open(page, [item()]);
      await expect(paginationOf(page)).toHaveCount(0);
    });

    test('totalPages が 2 以上なら、ページの切り替えが出る（3 ページ。いまのページが選ばれている）', async ({ page }) => {
      await open(page, [item()], '/loans', (m) => (m.listOverride = threePages));
      await expect(paginationOf(page)).toBeVisible();
      await expect(paginationOf(page).getByRole('button', { name: /page 1$/ })).toHaveAttribute('aria-current', 'page');
      await expect(paginationOf(page).getByRole('button', { name: /page 3$/ })).toBeVisible();
      await expect(count(page)).toHaveText('120件');
    });

    test('ページの数字を押すと、page をアドレスと D-01 に入れて読み直す。1 のときは page を書かない', async ({ page }) => {
      const mock = await open(page, [item()], '/loans', (m) => (m.listOverride = threePages));
      await expect(paginationOf(page)).toBeVisible();
      await paginationOf(page).getByRole('button', { name: /page 2$/ }).click();
      await expectSearch(page, '?page=2');
      await expect.poll(() => mock.listQueries.at(-1)).toBe('page=2');
      await expect(paginationOf(page).getByRole('button', { name: /page 2$/ })).toHaveAttribute('aria-current', 'page');
      await paginationOf(page).getByRole('button', { name: /page 1$/ }).click();
      await expectSearch(page, '');
      await expect.poll(() => mock.listQueries.at(-1)).toBe('');
    });

    test('ページを切り替えると、画面の上までスクロールする', async ({ page }) => {
      await open(page, [item()], '/loans', (m) => (m.listOverride = threePages));
      const pagination = paginationOf(page);
      await pagination.scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await pagination.getByRole('button', { name: /page 2$/ }).click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('条件を変える（状態を選ぶ）と、ページは 1 に戻る', async ({ page }) => {
      await open(page, [item()], '/loans?page=2', (m) => (m.listOverride = threePages));
      await expect(paginationOf(page).getByRole('button', { name: /page 2$/ })).toHaveAttribute('aria-current', 'page');
      await statusBox(page).click();
      await page.getByRole('option', { name: '貸出中', exact: true }).click();
      await expectSearch(page, '?returnStatus=LENT');
    });

    test('範囲外のページ（items が空で totalCount が 1 以上）：最後のページに直して読み直す。アドレスも直す（0件の表は出さない）', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, []);
      mock.listOverride = (q) => {
        const p = Number(q.get('page') ?? '1');
        return p > 3
          ? { items: [], page: p, size: 50, totalCount: 120, totalPages: 3 }
          : { items: [item({ managementNo: `P${p}` })], page: p, size: 50, totalCount: 120, totalPages: 3 };
      };
      await page.goto('/loans?page=99');
      await expectSearch(page, '?page=3');
      await expect(rows(page)).toHaveCount(1);
      await expect(cellOf(rows(page).nth(0), 1)).toHaveText('P3');
      await expect(count(page)).toHaveText('120件');
      expect(mock.listQueries).toContain('page=99');
      expect(mock.listQueries.at(-1)).toBe('page=3');
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('修正のダイアログ（3章 No.24〜33、5章 No.8〜11）', () => {
    test('開く：名前は「貸出履歴の修正」。管理番号は表示のみ。借用者は氏名だけ。貸出日・返却予定日・返却日・メモは、その行の値', async ({ page }) => {
      await open(page, [item({ memo: 'メモです' }), returnedItem()]);
      const dlg = await openEdit(page);
      await expect(dlg).toContainText(/管理番号\s*E012/);
      await expect(dlg.getByLabel(/^管理番号/)).toHaveCount(0);
      await expect(dlg.getByLabel(/^借用者/)).toHaveValue('山田太郎');
      await expect(dialogField(dlg, '貸出日')).toHaveValue('2026-11-02');
      await expect(dialogField(dlg, '返却予定日')).toHaveValue('2026-11-30');
      await expect(dialogField(dlg, '返却日')).toHaveValue('');
      await expect(dlg.getByLabel('メモ')).toHaveValue('メモです');
      await expect(saveButton(dlg)).toBeEnabled();
      await expect(cancelButton(dlg)).toBeEnabled();
    });

    test('開く（返却済みの行）：返却日・返却予定日の最初の値。返却予定日がない行は空', async ({ page }) => {
      await open(page);
      const dlg = await openEdit(page, 'A001');
      await expect(dlg.getByLabel(/^借用者/)).toHaveValue('佐藤次郎');
      await expect(dialogField(dlg, '返却予定日')).toHaveValue('');
      await expect(dialogField(dlg, '返却日')).toHaveValue('2026-09-28');
      await expect(dlg.getByLabel('メモ')).toHaveValue('傷');
    });

    test('何も変えずに「保存する」：そのまま D-02 を呼ぶ（その行の id と version を付ける。空の欄は null）。ダイアログを閉じ、緑の帯「修正しました（E012）」を出し、一覧を読み直す', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.updateIds).toEqual(['11']);
      expect(mock.updateBodies).toEqual([
        { userId: 5, lentOn: '2026-11-02', dueOn: '2026-11-30', returnedOn: null, memo: null, version: 3 },
      ]);
      await expectReloaded(page, mock);
    });

    test('値を変えて保存：借用者・貸出日・返却予定日・返却日・メモを D-02 に送る。メモの前後の空白は取り除く', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      await pickBorrower(page, dlg, USERS[1], '山本');
      await dialogField(dlg, '貸出日').fill('2026-10-01');
      await dialogField(dlg, '返却予定日').fill('2026-10-31');
      await dialogField(dlg, '返却日').fill('2026-10-20');
      await dlg.getByLabel('メモ').fill('  画面に傷  ');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies).toEqual([
        { userId: 6, lentOn: '2026-10-01', dueOn: '2026-10-31', returnedOn: '2026-10-20', memo: '画面に傷', version: 3 },
      ]);
    });

    test('空にして保存：返却予定日・返却日・メモを空にすると、null で送る（空の文字は送らない）。メモが空白だけでも null', async ({ page }) => {
      const mock = await open(page, [returnedItem({ dueOn: '2026-09-30' })]);
      const dlg = await openEdit(page, 'A001');
      await dialogField(dlg, '返却予定日').fill('');
      await dialogField(dlg, '返却日').fill('');
      await dlg.getByLabel('メモ').fill('   ');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('A001'));
      expect(mock.updateBodies).toEqual([
        { userId: 7, lentOn: '2026-04-01', dueOn: null, returnedOn: null, memo: null, version: 1 },
      ]);
    });

    test('借用者を選び直す：欄を開くと候補が出る（G-07。打つと 300 ミリ秒待って keyword に入れる）。選ぶと、その人の userId を送る', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const input = dlg.getByLabel(/^借用者/);
      await input.click();
      await expect(page.getByRole('option')).toHaveCount(3);
      await expect.poll(() => mock.userKeywords.includes(null)).toBe(true);
      await pickBorrower(page, dlg, USERS[2], '佐藤');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].userId).toBe(7);
    });

    test('借用者の欄に文字を打つと、300 ミリ秒待って、その文字を keyword にして G-07 を呼び、候補が絞られる。前後の空白は取り除く', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const input = dlg.getByLabel(/^借用者/);
      await input.fill('');
      await input.pressSequentially(' 佐藤 ');
      await expect.poll(() => mock.userKeywords).toContain('佐藤');
      // 候補は、サーバーが絞って返した人になる（G-07 の返事。氏名かメールアドレスに keyword を含む人）
      await expect(page.getByRole('option', { name: userLabel(USERS[2]), exact: true })).toBeVisible();
      await expect(page.getByRole('option', { name: userLabel(USERS[0]), exact: true })).toHaveCount(0);
      await expect(page.getByRole('option', { name: userLabel(USERS[1]), exact: true })).toHaveCount(0);
    });

    test('借用者の欄は、100文字までしか入らない', async ({ page }) => {
      await open(page);
      const dlg = await openEdit(page);
      const input = dlg.getByLabel(/^借用者/);
      await input.fill('あ'.repeat(101));
      await expect(input).toHaveValue('あ'.repeat(100));
    });

    test('借用者を変えないとき、欄に残した文字のままなら、そのまま保存できる（メールアドレスなしの氏名だけの最初の値）', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      await expect(dlg.getByLabel(/^借用者/)).toHaveValue('山田太郎');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].userId).toBe(5);
    });

    test('キャンセル：保存しないで閉じる。開き直すと、その行の最初の値に戻っている（入れた値は残らない）', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      await dialogField(dlg, '貸出日').fill('2026-10-01');
      await dlg.getByLabel('メモ').fill('消える');
      await cancelButton(dlg).click();
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.updateIds).toEqual([]);
      await expectNotReloaded(page, mock);
      const again = await openEdit(page);
      await expect(dialogField(again, '貸出日')).toHaveValue('2026-11-02');
      await expect(again.getByLabel('メモ')).toHaveValue('');
    });

    test('処理中（D-02 の返事を待つ間）：「保存する」と「キャンセル」を押せない。窓の外・Esc でも閉じない。返事が来たら閉じる', async ({ page }) => {
      const mock = await open(page);
      const held = gate();
      mock.updateGate = held.promise;
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expect(saveButton(dlg)).toBeDisabled();
      await expect(cancelButton(dlg)).toBeDisabled();
      await page.mouse.click(5, 5);
      await page.keyboard.press('Escape');
      await expect(dlg).toBeVisible();
      expect(mock.updateIds).toEqual(['11']);
      held.release();
      await expectSuccess(page, MSG.edited('E012'));
      await expect(dialog(page)).toHaveCount(0);
    });

    test('修正を始める前に、前の帯を消す', async ({ page }) => {
      await open(page);
      const first = await openEdit(page);
      await saveButton(first).click();
      await expectSuccess(page, MSG.edited('E012'));
      await openEdit(page);
      await expect(bar(page)).toHaveCount(0);
    });

    test('成功したあとの読み直しは、いまの探す条件・ページのまま。条件に合わなくなった行（貸出中で絞って、返却日を入れた行）は、一覧から消える', async ({ page }) => {
      const mock = await open(page, [item(), item({ id: 13, managementNo: 'E013', overdue: false })], '/loans?returnStatus=LENT');
      mock.onUpdated = () => {
        mock.items = mock.items.filter((i) => i.id !== 11);
      };
      const dlg = await openEdit(page);
      await dialogField(dlg, '返却日').fill('2026-11-10');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      await expectReloaded(page, mock);
      expect(mock.listQueries.at(-1)).toBe('returnStatus=LENT');
      await expectSearch(page, '?returnStatus=LENT');
      await expect(rows(page)).toHaveCount(1);
      await expect(rowOf(page, 'E012')).toHaveCount(0);
      await expect(count(page)).toHaveText('1件');
    });

    test('読み直しの間は、表が隠れて、「検索」などを押せない。読み直しが終わると、元に戻る', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const held = gate();
      mock.listGates.push(held.promise);
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      await expect(loading(page)).toBeVisible();
      await expect(page.getByTestId('loan-history-table')).toHaveCount(0);
      await expect(button(page, '検索')).toBeDisabled();
      await expect(button(page, '条件をクリア')).toBeDisabled();
      await expect(statusBox(page)).toHaveAttribute('aria-disabled', 'true');
      held.release();
      await expect(rows(page)).toHaveCount(2);
      await expect(button(page, '検索')).toBeEnabled();
      await expect(rowOf(page, 'E012').getByRole('button', { name: '修正', exact: true })).toBeEnabled();
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('修正の入力チェック（4章。「保存する」を押したときに確かめる）', () => {
    test('貸出日：空・明日は「貸出日は今日以前の日付を入力してください」。今日は通る', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const lentOn = dialogField(dlg, '貸出日');
      await lentOn.fill('');
      await saveButton(dlg).click();
      await expect(lentOn).toHaveAccessibleDescription(MSG.lentOnInvalid);
      expect(mock.updateBodies).toEqual([]);
      await lentOn.fill(japanDate(1));
      await saveButton(dlg).click();
      await expect(lentOn).toHaveAccessibleDescription(MSG.lentOnInvalid);
      expect(mock.updateBodies).toEqual([]);
      await dialogField(dlg, '返却予定日').fill('');
      await lentOn.fill(japanDate());
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].lentOn).toBe(japanDate());
    });

    test('貸出日を途中までしか入れていない（日付として読めない）：貸出日の誤りの文が出て、送らない。入れ切ると消える', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const lentOn = dialogField(dlg, '貸出日');
      await lentOn.fill('');
      await lentOn.focus();
      await page.keyboard.type('12');
      expect(await lentOn.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);
      await saveButton(dlg).click();
      await expect(lentOn).toHaveAccessibleDescription(MSG.lentOnInvalid);
      expect(mock.updateBodies).toEqual([]);
      await lentOn.fill('2026-11-02');
      await expect(lentOn).toHaveAccessibleDescription('');
    });

    test('返却予定日が貸出日より前：「返却予定日は貸出日以降の日付を入力してください」。同じ日は通る。空は任意', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const dueOn = dialogField(dlg, '返却予定日');
      await dueOn.fill('2026-11-01');
      await saveButton(dlg).click();
      await expect(dueOn).toHaveAccessibleDescription(MSG.dueOnInvalid);
      expect(mock.updateBodies).toEqual([]);
      await dueOn.fill('2026-11-02');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].dueOn).toBe('2026-11-02');
    });

    test('返却予定日を途中までしか入れていないときも、返却予定日の誤りの文が出て、送らない', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const dueOn = dialogField(dlg, '返却予定日');
      await dueOn.fill('');
      await dueOn.focus();
      await page.keyboard.type('12');
      await saveButton(dlg).click();
      await expect(dueOn).toHaveAccessibleDescription(MSG.dueOnInvalid);
      expect(mock.updateBodies).toEqual([]);
    });

    test('返却日が貸出日より前：「返却日は貸出日以降にしてください」。貸出日と同じ日は通る', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const returnedOn = dialogField(dlg, '返却日');
      await returnedOn.fill('2026-11-01');
      await saveButton(dlg).click();
      await expect(returnedOn).toHaveAccessibleDescription(MSG.returnedOnBeforeLent);
      expect(mock.updateBodies).toEqual([]);
      await returnedOn.fill('2026-11-02');
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].returnedOn).toBe('2026-11-02');
    });

    test('返却日が明日：「返却日は今日以前の日付を入力してください」。今日は通る', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const returnedOn = dialogField(dlg, '返却日');
      await returnedOn.fill(japanDate(1));
      await saveButton(dlg).click();
      await expect(returnedOn).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      expect(mock.updateBodies).toEqual([]);
      await returnedOn.fill(japanDate());
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].returnedOn).toBe(japanDate());
    });

    test('返却日を途中までしか入れていない：返却日の誤りの文（今日以前）が出て、送らない', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const returnedOn = dialogField(dlg, '返却日');
      await returnedOn.focus();
      await page.keyboard.type('12');
      await saveButton(dlg).click();
      await expect(returnedOn).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      expect(mock.updateBodies).toEqual([]);
    });

    test('メモが201文字：「メモは200文字以内で入力してください」。200文字は通る。前後の空白は数えない', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      const memo = dlg.getByLabel('メモ');
      await memo.fill('あ'.repeat(201));
      await saveButton(dlg).click();
      await expect(memo).toHaveAccessibleDescription(MSG.memoTooLong);
      expect(mock.updateBodies).toEqual([]);
      await memo.fill(` ${'あ'.repeat(200)} `);
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies[0].memo).toBe('あ'.repeat(200));
    });

    test('誤りがあるときは、API を呼ばず、誤りのある欄をまとめてすべて出す。直した欄の文だけが消える', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      await dialogField(dlg, '貸出日').fill(japanDate(1));
      await dialogField(dlg, '返却予定日').fill('2026-01-01');
      await dialogField(dlg, '返却日').fill(japanDate(2));
      await dlg.getByLabel('メモ').fill('あ'.repeat(201));
      await saveButton(dlg).click();
      await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
      await expect(dialogField(dlg, '返却予定日')).toHaveAccessibleDescription(MSG.dueOnInvalid);
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      await expect(dlg.getByLabel('メモ')).toHaveAccessibleDescription(MSG.memoTooLong);
      expect(mock.updateBodies).toEqual([]);
      // 人が直した欄の文だけが消える
      await dlg.getByLabel('メモ').fill('短い');
      await expect(dlg.getByLabel('メモ')).toHaveAccessibleDescription('');
      await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnInvalid);
    });

    test('貸出日の誤りと返却日の誤りは、1つの欄に1つの文だけ（今日より後の貸出日と、その前の返却日でも、返却日の文は1つ）', async ({ page }) => {
      await open(page);
      const dlg = await openEdit(page);
      await dialogField(dlg, '貸出日').fill(japanDate(1));
      await dialogField(dlg, '返却日').fill(japanDate(-400));
      await saveButton(dlg).click();
      await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnBeforeLent);
    });

    test('貸出日の入力欄の max は今日、返却日の min は貸出日・max は今日、返却予定日の min は貸出日', async ({ page }) => {
      await open(page);
      const dlg = await openEdit(page);
      await expect(dialogField(dlg, '貸出日')).toHaveAttribute('max', japanDate());
      await expect(dialogField(dlg, '返却日')).toHaveAttribute('min', '2026-11-02');
      await expect(dialogField(dlg, '返却日')).toHaveAttribute('max', japanDate());
      await expect(dialogField(dlg, '返却予定日')).toHaveAttribute('min', '2026-11-02');
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('修正で失敗したとき（9.2、10章 No.11・21）', () => {
    test('400（入力欄ごとの誤り）：サーバーの文を、その欄の下に出す。ダイアログは開いたまま。入れた値は消さない（返却日の E00042・E00098 を含む）', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = {
        status: 400,
        message: '入力内容に誤りがあります。',
        errors: [
          { field: 'userId', message: MSG.noBorrower },
          { field: 'returnedOn', message: MSG.notLatest },
          { field: 'memo', message: MSG.memoTooLong },
        ],
      };
      const dlg = await openEdit(page);
      await dlg.getByLabel('メモ').fill('入れた値');
      await dialogField(dlg, '返却日').fill('');
      await saveButton(dlg).click();
      await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription(MSG.noBorrower);
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.notLatest);
      await expect(dlg.getByLabel('メモ')).toHaveAccessibleDescription(MSG.memoTooLong);
      await expect(dlg).toBeVisible();
      await expect(dlg.getByLabel('メモ')).toHaveValue('入れた値');
      await expect(bar(page)).toHaveCount(0);
      await expectNotReloaded(page, mock);
    });

    test('400（削除済みの備品の履歴で、返却日を空にした）：E00098 を返却日の欄の下に出す', async ({ page }) => {
      const mock = await open(page, [item({ equipmentDeleted: true })]);
      mock.updateReply = {
        status: 400,
        message: '入力内容に誤りがあります。',
        errors: [{ field: 'returnedOn', message: MSG.equipmentDeleted }],
      };
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.equipmentDeleted);
      await expect(dlg).toBeVisible();
    });

    test('400（errors なし：期間の重なり E00043）：赤の帯ではなく、ダイアログの中に出す。開いたまま、値は消さない。どれかの欄を直すと消える', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 400, message: MSG.overlap };
      const dlg = await openEdit(page);
      await dlg.getByLabel('メモ').fill('入れた値');
      await saveButton(dlg).click();
      await expect(dlg.getByRole('alert')).toHaveText(MSG.overlap);
      await expect(bar(page)).toHaveCount(0);
      await expect(dlg.getByLabel('メモ')).toHaveValue('入れた値');
      await expectNotReloaded(page, mock);
      await dlg.getByLabel('メモ').fill('入れ直した');
      await expect(dlg.getByRole('alert')).toHaveCount(0);
    });

    test('「保存する」を押し直すと、前の重なりの文を消してから送る', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 400, message: MSG.overlap };
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expect(dlg.getByRole('alert')).toHaveText(MSG.overlap);
      mock.updateReply = null;
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.updateIds).toEqual(['11', '11']);
    });

    test('403（権限が外された）：赤の帯「この操作を行う権限がありません。」。ダイアログは閉じる。読み直さない', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 403, message: MSG.forbidden };
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expectError(page, MSG.forbidden);
      await expect(dialog(page)).toHaveCount(0);
      await expectNotReloaded(page, mock);
    });

    test('404（ほかの人が先に取り消した）：赤の帯「対象が見つかりません。」。ダイアログは閉じて、一覧を読み直す', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 404, message: MSG.notFound };
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expectError(page, MSG.notFound);
      await expect(dialog(page)).toHaveCount(0);
      await expectReloaded(page, mock);
      await expect(page.getByTestId('error-page')).toHaveCount(0);
    });

    test('409（ほかの人が先に保存した）：赤の帯に、サーバーの文（E00044）。ダイアログは閉じて、一覧を読み直す。開き直すと、最新の値', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 409, message: MSG.changedByOther };
      const dlg = await openEdit(page);
      await dlg.getByLabel('メモ').fill('消える値');
      mock.items = [item({ memo: '先に直された', version: 4 })];
      await saveButton(dlg).click();
      await expectError(page, MSG.changedByOther);
      await expect(dialog(page)).toHaveCount(0);
      await expectReloaded(page, mock);
      const again = await openEdit(page);
      await expect(again.getByLabel('メモ')).toHaveValue('先に直された');
      mock.updateReply = null;
      await saveButton(again).click();
      await expectSuccess(page, MSG.edited('E012'));
      expect(mock.updateBodies.at(-1)?.version).toBe(4);
    });

    test('503（操作が重なった）：赤の帯にサーバーの文。ダイアログは開いたまま（もう一度押せる）。読み直さない', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 503, message: MSG.busy };
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expectError(page, MSG.busy);
      await expect(dlg).toBeVisible();
      await expect(saveButton(dlg)).toBeEnabled();
      await expectNotReloaded(page, mock);
      mock.updateReply = null;
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
    });

    test('500：赤の帯「問題が発生しました。…」。ダイアログは開いたまま', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 500, message: MSG.system };
      const dlg = await openEdit(page);
      await dlg.getByLabel('メモ').fill('残る値');
      await saveButton(dlg).click();
      await expectError(page, MSG.system);
      await expect(dlg).toBeVisible();
      await expect(dlg.getByLabel('メモ')).toHaveValue('残る値');
    });

    test('つながらない：赤の帯「問題が発生しました。…」。ダイアログは開いたまま。つながれば、もう一度押せる', async ({ page }) => {
      const mock = await open(page);
      mock.networkDown = true;
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expectError(page, MSG.system);
      await expect(dlg).toBeVisible();
      await expect(saveButton(dlg)).toBeEnabled();
      mock.networkDown = false;
      await saveButton(dlg).click();
      await expectSuccess(page, MSG.edited('E012'));
    });

    test('401（途中でログインが切れた）：ログイン画面に移る', async ({ page }) => {
      const mock = await open(page);
      mock.updateReply = { status: 401, message: 'ログインしてください。' };
      const dlg = await openEdit(page);
      await saveButton(dlg).click();
      await expect(page).toHaveURL(/\/login/);
    });

    test('借用者の候補（G-07）の失敗：赤の帯。ダイアログは開いたまま。候補の欄は空のまま', async ({ page }) => {
      const mock = await open(page);
      mock.userReply = { status: 500, message: MSG.system };
      const dlg = await openEdit(page);
      await dlg.getByLabel(/^借用者/).click();
      await expectError(page, MSG.system);
      await expect(dlg).toBeVisible();
      await expect(page.getByRole('option')).toHaveCount(0);
    });

    test('借用者の候補（G-07）の 403：赤の帯に、権限がない文', async ({ page }) => {
      const mock = await open(page);
      mock.userReply = { status: 403, message: MSG.forbidden };
      const dlg = await openEdit(page);
      await dlg.getByLabel(/^借用者/).click();
      await expectError(page, MSG.forbidden);
      await expect(dlg).toBeVisible();
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('取り消し（5章 No.12〜14、9.1・9.2）', () => {
    test('「取り消し」を押すと、確認のダイアログが開く（M-070。実行ボタンは「取り消す」）。D-03 はまだ呼ばない', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openCancel(page);
      await expect(dlg.getByRole('button', { name: '取り消す', exact: true })).toBeVisible();
      await expect(cancelButton(dlg)).toBeVisible();
      expect(mock.deleteIds).toEqual([]);
    });

    test('確認で「キャンセル」：何も起きないで閉じる（D-03 を呼ばない・読み直さない）。窓の外を押しても同じ', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openCancel(page);
      await cancelButton(dlg).click();
      await expect(dialog(page)).toHaveCount(0);
      await openCancel(page);
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.deleteIds).toEqual([]);
      await expectNotReloaded(page, mock);
      await expect(bar(page)).toHaveCount(0);
    });

    test('「取り消す」：D-03 をその行の id で呼ぶ（本文なし）。ダイアログを閉じ、緑の帯「取り消しました（E012）」。一覧を読み直し、その行は消える', async ({ page }) => {
      const mock = await open(page);
      mock.onDeleted = () => {
        mock.items = mock.items.filter((i) => i.id !== 11);
      };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectSuccess(page, MSG.cancelled('E012'));
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.deleteIds).toEqual(['11']);
      expect(mock.deleteBodies).toEqual([null]);
      await expectReloaded(page, mock);
      await expect(rows(page)).toHaveCount(1);
      await expect(rowOf(page, 'E012')).toHaveCount(0);
      await expect(count(page)).toHaveText('1件');
    });

    test('削除済みの備品の履歴も、取り消せる', async ({ page }) => {
      const mock = await open(page, [returnedItem({ equipmentDeleted: true })]);
      const dlg = await openCancel(page, 'A001');
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectSuccess(page, MSG.cancelled('A001'));
      expect(mock.deleteIds).toEqual(['12']);
    });

    test('処理中（D-03 の返事を待つ間）：「取り消す」を押せない。「キャンセル」・窓の外を押しても閉じない。返事が来たら閉じる', async ({ page }) => {
      const mock = await open(page);
      const held = gate();
      mock.deleteGate = held.promise;
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expect(dlg.getByRole('button', { name: '取り消す', exact: true })).toBeDisabled();
      await cancelButton(dlg).click();
      await page.mouse.click(5, 5);
      await expect(dlg).toBeVisible();
      expect(mock.deleteIds).toEqual(['11']);
      held.release();
      await expectSuccess(page, MSG.cancelled('E012'));
      await expect(dialog(page)).toHaveCount(0);
    });

    test('取り消しを始める前に、前の帯を消す', async ({ page }) => {
      await open(page);
      const first = await openEdit(page);
      await saveButton(first).click();
      await expectSuccess(page, MSG.edited('E012'));
      await openCancel(page);
      await expect(bar(page)).toHaveCount(0);
    });

    test('取り消しで、最後のページのたった1件がなくなったとき：最後のページに直して読み直す（0件の表を出さない）', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, []);
      let removed = false;
      mock.listOverride = (q) => {
        const p = Number(q.get('page') ?? '1');
        if (p === 2) {
          return removed
            ? { items: [], page: 2, size: 50, totalCount: 50, totalPages: 1 }
            : { items: [item()], page: 2, size: 50, totalCount: 51, totalPages: 2 };
        }
        return { items: [item({ managementNo: 'F001' })], page: 1, size: 50, totalCount: removed ? 50 : 51, totalPages: removed ? 1 : 2 };
      };
      mock.onDeleted = () => {
        removed = true;
      };
      await page.goto('/loans?page=2');
      await expect(rowOf(page, 'E012')).toBeVisible();
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectSuccess(page, MSG.cancelled('E012'));
      await expectSearch(page, '');
      await expect(rowOf(page, 'F001')).toBeVisible();
      await expect(count(page)).toHaveText('50件');
    });

    test('失敗 404（すでに取り消されていた）：赤の帯「対象が見つかりません。」。確認のダイアログは閉じて、一覧を読み直す', async ({ page }) => {
      const mock = await open(page);
      mock.deleteReply = { status: 404, message: MSG.notFound };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectError(page, MSG.notFound);
      await expect(dialog(page)).toHaveCount(0);
      await expectReloaded(page, mock);
      await expect(page.getByTestId('error-page')).toHaveCount(0);
    });

    test('失敗 403：赤の帯。確認のダイアログは閉じる。読み直さない', async ({ page }) => {
      const mock = await open(page);
      mock.deleteReply = { status: 403, message: MSG.forbidden };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectError(page, MSG.forbidden);
      await expect(dialog(page)).toHaveCount(0);
      await expectNotReloaded(page, mock);
    });

    test('失敗 400（D-03。画面からは起きない）：赤の帯にサーバーの文。確認のダイアログは閉じて、読み直す', async ({ page }) => {
      const mock = await open(page);
      mock.deleteReply = { status: 400, message: '入力内容に誤りがあります。' };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectError(page, '入力内容に誤りがあります。');
      await expect(dialog(page)).toHaveCount(0);
      await expectReloaded(page, mock);
    });

    test('失敗 503：赤の帯。確認のダイアログは開いたまま。もう一度「取り消す」を押せる', async ({ page }) => {
      const mock = await open(page);
      mock.deleteReply = { status: 503, message: MSG.busy };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectError(page, MSG.busy);
      await expect(dlg).toBeVisible();
      await expect(dlg.getByRole('button', { name: '取り消す', exact: true })).toBeEnabled();
      await expectNotReloaded(page, mock);
      mock.deleteReply = null;
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectSuccess(page, MSG.cancelled('E012'));
      expect(mock.deleteIds).toEqual(['11', '11']);
    });

    test('失敗 500・つながらない：赤の帯「問題が発生しました。…」。確認のダイアログは開いたまま。閉じる（キャンセル）こともできる', async ({ page }) => {
      const mock = await open(page);
      mock.deleteReply = { status: 500, message: MSG.system };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expectError(page, MSG.system);
      await expect(dlg).toBeVisible();
      mock.deleteReply = null;
      mock.networkDown = true;
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expect.poll(() => mock.deleteIds.length).toBe(2);
      await expectError(page, MSG.system);
      await expect(dlg).toBeVisible();
      await cancelButton(dlg).click();
      await expect(dialog(page)).toHaveCount(0);
    });

    test('401（途中でログインが切れた）：ログイン画面に移る', async ({ page }) => {
      const mock = await open(page);
      mock.deleteReply = { status: 401, message: 'ログインしてください。' };
      const dlg = await openCancel(page);
      await dlg.getByRole('button', { name: '取り消す', exact: true }).click();
      await expect(page).toHaveURL(/\/login/);
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('画面の移り方（8章）', () => {
    test('管理番号のリンクを押すと、S-08（/equipment/{備品の id}）に移る。ブラウザの「戻る」で、同じ探す条件の S-10 に戻る', async ({ page }) => {
      const mock = await open(page, [item()], '/loans?managementNo=E01&returnStatus=LENT');
      await page.getByRole('link', { name: 'E012' }).click();
      await expect(page).toHaveURL('/equipment/101');
      await expect.poll(() => mock.equipmentIds).toContain('101');
      await page.goBack();
      await expectSearch(page, '?managementNo=E01&returnStatus=LENT');
      await expect(managementNoBox(page)).toHaveValue('E01');
      await expect(statusBox(page)).toHaveText('貸出中');
      await expect(count(page)).toHaveText('1件');
      expect(mock.listQueries.at(-1)).toBe('managementNo=E01&returnStatus=LENT');
    });

    test('読み直しの間は、管理番号のリンクが押せない（文字だけになる）', async ({ page }) => {
      const mock = await open(page, [item()]);
      const held = gate();
      mock.listGates.push(held.promise);
      await managementNoBox(page).fill('E012');
      await button(page, '検索').click();
      await expect(loading(page)).toBeVisible();
      await expect(page.getByRole('link', { name: 'E012' })).toHaveCount(0);
      held.release();
      await expect(page.getByRole('link', { name: 'E012' })).toBeVisible();
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('一覧の読み込みに失敗したとき（6章、9.2）', () => {
    test('画面を開いたときの D-01 が 500：S-19（システムの不具合）', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, [item()]);
      mock.listReplies = [{ status: 500, message: MSG.system }, { status: 500, message: MSG.system }];
      await page.goto('/loans');
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.systemError);
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'systemError');
    });

    test('画面を開いたときの D-01 が 403：S-19（権限がない）', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, [item()]);
      mock.listReplies = [{ status: 403, message: MSG.forbidden }, { status: 403, message: MSG.forbidden }];
      await page.goto('/loans');
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.forbidden);
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'forbidden');
    });

    test('画面を開いたときの D-01 が 401（ログインが切れた）：ログイン画面に移る', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, [item()]);
      mock.listReplies = [{ status: 401, message: 'ログインしてください。' }, { status: 401, message: 'ログインしてください。' }];
      await page.goto('/loans');
      await expect(page).toHaveURL(/\/login/);
    });

    test('探す条件を変えたあとの読み込みの失敗も、S-19', async ({ page }) => {
      const mock = await open(page);
      mock.listReplies = [{ status: 500, message: MSG.system }];
      await managementNoBox(page).fill('A001');
      await button(page, '検索').click();
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.systemError);
    });

    test('修正のあとの読み直しの失敗も、S-19', async ({ page }) => {
      const mock = await open(page);
      const dlg = await openEdit(page);
      mock.listReplies = [{ status: 500, message: MSG.system }];
      await saveButton(dlg).click();
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.systemError);
    });
  });
});

// =====================================================================================
// 画面の大きさ（スマートフォンと PC の両方）：見え方のテスト（詳細設計 2.3、10章 No.4・No.23）
// =====================================================================================
test.describe('S-10 貸出履歴：画面の大きさ（スマートフォンと PC）', () => {
  /** 長い値を入れた履歴（横にスクロールしなくても使えるかを見る） */
  const longItems = () => [
    item({
      managementNo: 'A'.repeat(40),
      maker: 'とても長いメーカー名'.repeat(5),
      model: 'ThinkPad-X1-Carbon-Gen-11-Extra-Long-Model-Name-0123456789-0123456789-0123456789',
      borrowerName: '長い名前'.repeat(15),
      memo: 'とても長いメモ'.repeat(30),
    }),
    returnedItem(),
  ];

  test('一覧は、スマートフォンでも PC でも表のまま（カードにしない）。10列の見出しが出る', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('loan-history-table')).toBeVisible();
    await expect(page.getByRole('columnheader')).toHaveCount(10);
    await expect(rows(page)).toHaveCount(2);
    await expect(cellOf(rows(page).nth(0), 1)).toHaveText('E012');
  });

  test('画面全体は横にスクロールしない（長い管理番号・メーカー・モデル・借用者・メモでも）。広い表は、表だけを横にスクロールする', async ({ page }) => {
    await open(page, longItems());
    await noOverflow(page);
    const table = page.getByTestId('loan-history-table');
    const container = table.locator('xpath=..');
    const widths = await container.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    if (isMobile()) {
      // スマートフォンでは、表が表の入れ物より広く、入れ物の中で横にスクロールできる
      expect(widths.scroll).toBeGreaterThan(widths.client);
      expect(await container.evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
    }
    await expect(cellOf(rows(page).nth(0), 7)).toContainText('とても長いメモ');
  });

  test('探す条件：スマートフォンでは縦に並べる（すべての欄は横いっぱい。折りたたまない）。PC では横に並べる', async ({ page }) => {
    await open(page);
    const no = await managementNoBox(page).boundingBox();
    const borrower = await borrowerBox(page).boundingBox();
    const status = await statusBox(page).boundingBox();
    expect(no && borrower && status).toBeTruthy();
    if (isMobile()) {
      expect(borrower!.y).toBeGreaterThan(no!.y + no!.height - 1);
      expect(status!.y).toBeGreaterThan(borrower!.y + borrower!.height - 1);
      const viewport = page.viewportSize()!;
      expect(no!.width).toBeGreaterThan(viewport.width * 0.8);
      // 折りたたまない：欄が最初から出ている
      await expect(button(page, '絞り込み')).toHaveCount(0);
    } else {
      expect(Math.abs(borrower!.y - no!.y)).toBeLessThan(4);
      expect(borrower!.x).toBeGreaterThan(no!.x + no!.width - 1);
    }
    await noOverflow(page);
  });

  test('ボタンの高さは 44px 以上（検索・条件をクリア・修正・取り消し）', async ({ page }) => {
    await open(page);
    for (const name of ['検索', '条件をクリア']) {
      const box = await button(page, name).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
    for (const name of ['修正', '取り消し']) {
      const box = await rows(page).nth(0).getByRole('button', { name, exact: true }).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
  });

  test('貸出日の期間の誤りの文が出ても、画面は横にスクロールしない', async ({ page }) => {
    await open(page);
    await lentFromBox(page).fill('2026-11-30');
    await lentToBox(page).fill('2026-10-01');
    await button(page, '検索').click();
    await expect(page.getByText(MSG.lentRange)).toBeVisible();
    await noOverflow(page);
  });

  test('修正のダイアログ：画面の幅に収まって開く（横にスクロールしない）。ボタンの高さは 44px 以上。スマートフォンでは、すべての欄を1列に縦に並べる。PC では、貸出日と返却予定日、返却日とメモを1行に2つ並べる', async ({ page }) => {
    // 幅の広い文字にする。A では、折り返しがなくても PC のダイアログの本文に収まってしまう
    const longNo = 'W'.repeat(60);
    await open(page, [item({ managementNo: longNo })]);
    const dlg = await openEdit(page, longNo);
    const viewport = page.viewportSize()!;
    const box = await dlg.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    await noContentOverflow(dlg);
    for (const name of ['キャンセル', '保存する']) {
      const b = await dlg.getByRole('button', { name, exact: true }).boundingBox();
      expect(b?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
    const lentOn = await dialogField(dlg, '貸出日').boundingBox();
    const dueOn = await dialogField(dlg, '返却予定日').boundingBox();
    const returnedOn = await dialogField(dlg, '返却日').boundingBox();
    // メモは複数行の入力欄なので、入力欄の枠（FormControl）の位置で比べる
    const memo = await dlg.getByLabel('メモ').locator('xpath=ancestor::*[contains(@class,"MuiFormControl-root")][1]').boundingBox();
    const returnedOnBox = await dialogField(dlg, '返却日').locator('xpath=ancestor::*[contains(@class,"MuiFormControl-root")][1]').boundingBox();
    if (isMobile()) {
      expect(dueOn!.y).toBeGreaterThan(lentOn!.y + lentOn!.height - 1);
      expect(returnedOn!.y).toBeGreaterThan(dueOn!.y + dueOn!.height - 1);
      expect(memo!.y).toBeGreaterThan(returnedOnBox!.y + returnedOnBox!.height - 1);
    } else {
      expect(Math.abs(dueOn!.y - lentOn!.y)).toBeLessThan(4);
      expect(dueOn!.x).toBeGreaterThan(lentOn!.x + lentOn!.width - 1);
      expect(Math.abs(memo!.y - returnedOnBox!.y)).toBeLessThan(4);
      expect(memo!.x).toBeGreaterThan(returnedOnBox!.x + returnedOnBox!.width - 1);
    }
    await noOverflow(page);
  });

  test('修正のダイアログで、誤りの文がすべて出ても、画面の幅に収まる', async ({ page }) => {
    await open(page);
    const dlg = await openEdit(page);
    await dialogField(dlg, '貸出日').fill(japanDate(1));
    await dialogField(dlg, '返却予定日').fill('2026-01-01');
    await dialogField(dlg, '返却日').fill(japanDate(2));
    await dlg.getByLabel('メモ').fill('あ'.repeat(201));
    await saveButton(dlg).click();
    await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
    const box = await dlg.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await noContentOverflow(dlg);
    await noOverflow(page);
  });

  test('修正のダイアログの中の重なりの文（E00043）が出ても、画面の幅に収まる', async ({ page }) => {
    const mock = await open(page);
    mock.updateReply = { status: 400, message: MSG.overlap };
    const dlg = await openEdit(page);
    await saveButton(dlg).click();
    await expect(dlg.getByRole('alert')).toHaveText(MSG.overlap);
    const box = await dlg.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await noContentOverflow(dlg);
    await noOverflow(page);
  });

  test('取り消しの確認のダイアログが、画面の幅に収まって開く', async ({ page }) => {
    await open(page);
    const dlg = await openCancel(page);
    const box = await dlg.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await noContentOverflow(dlg);
    await noOverflow(page);
  });

  test('借用者の候補：スマートフォンでも、打つと候補が出て、選べる', async ({ page }) => {
    const mock = await open(page);
    const dlg = await openEdit(page);
    await pickBorrower(page, dlg, USERS[1], '山本');
    await saveButton(dlg).click();
    await expectSuccess(page, MSG.edited('E012'));
    expect(mock.updateBodies[0].userId).toBe(6);
  });

  test('ページの切り替えが出ても、画面は横にスクロールしない', async ({ page }) => {
    await open(page, [item()], '/loans', (m) => {
      m.listOverride = (q) => ({ items: manyItems(50), page: Number(q.get('page') ?? '1'), size: 50, totalCount: 120, totalPages: 3 });
    });
    await expect(paginationOf(page)).toBeVisible();
    await noOverflow(page);
  });
});
