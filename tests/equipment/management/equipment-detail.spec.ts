// S-08 備品詳細の画面のテスト（画面設計 11章、詳細設計 equipment/management/S-08_備品詳細.md、テスト方針 5章）。
// 期待する結果は、実装ではなく、画面設計 11章と S-08 の詳細設計（3章の項目、4章の入力チェック、5章の操作、6章の状態、7章の送る値、8章の移り方、9章のメッセージ）から決めた。
//
// 画面の大きさ：S-08 は、スマートフォン優先の画面ではない（画面一覧 7章）ので、動きのテストは PC の大きさだけで動かす。
// ただし、詳細設計 2.3 で決めたスマートフォンの見え方（貸出履歴はカード、横にスクロールしない、ボタンの高さ 44px 以上、ダイアログが画面に収まる）は、
// 「画面の大きさ」の組で、スマートフォンと PC の両方で確かめる（詳細設計 10章 No.20）。
//
// 本物の Server と本物のログインで確かめるもの：ログイン、権限項目（総務・一般社員。C-02 の返事は差し替える）、ない備品を開いたときの S-19（C-02 の 404。差し替えない）、K-01。
// 備品の API（C-02・C-05・C-06・C-07・C-08）と借用者の候補（G-07）は、page.route で差し替える（S-07・S-09 のテストと同じ考え方）。
// 理由：C-07・C-08・G-07 は、まだ Server にない。C-02・C-05・C-06 は、貸出中・廃棄・不明などの状態や、ほかの人が先に操作した（409）状態を、本物の Server では作りにくく、
// 本物の備品を作って消すと、種別管理（S-13）のテストの「使っている備品の数」が崩れるため。
// 画面から API への送り方（送る値）は、差し替えた API が受け取った値で確かめる。
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

// ---- 画面設計 11章・メッセージ一覧 3章の文（一字も変えずに写したもの） ----
const MSG = {
  noBorrower: '借用者を選んでください', // E00023
  lentOnInvalid: '貸出日は今日以前の日付を入力してください', // E00024
  lentOnBeforePrevious: (date: string) => `貸出日は、前回の返却日（${date}）以降にしてください`, // E00025
  dueOnInvalid: '返却予定日は貸出日以降の日付を入力してください', // E00026
  returnedOnInvalid: '返却日は今日以前の日付を入力してください', // E00027
  returnedOnBeforeLent: (date: string) => `返却日は貸出日（${date}）以降にしてください`, // E00028
  memoTooLong: 'メモは200文字以内で入力してください', // E00014
  confirmed: (no: string) => `確認しました（${no}）`, // M-041
  lent: (no: string) => `貸出を登録しました（${no}）`, // M-053
  returned: (no: string) => `返却を登録しました（${no}）`, // M-054
  deleted: (no: string) => `削除しました（${no}）`, // M-044
  deleteConfirm:
    'この備品を削除します。誤って登録した備品だけを削除してください。廃棄した備品は、削除ではなく、編集で管理状態を『廃棄』にしてください。', // M-043
  warnDisposed:
    'この備品は『廃棄』になっています。廃棄した備品は、削除せずに残しておくことをおすすめします。それでも削除しますか？', // W00088
  warnMissing:
    'この備品は『不明』になっています。見つかったときのために、削除せずに残しておくことをおすすめします。それでも削除しますか？', // W00089
  lentCannotDelete: '貸出中の備品は削除できません。先に返却を登録してください。',
  notManaged: '管理中の備品だけ確認できます。',
  alreadyLent: 'この備品はすでに貸し出されています',
  alreadyReturned: 'この備品はすでに返却されています',
  forbidden: 'この操作を行う権限がありません。',
  notFound: '対象が見つかりません。',
  busy: 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。',
  system: '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。',
};
const ERROR_PAGE = {
  forbidden: 'このページを見る権限がありません。',
  notFound: 'ページが見つかりません。',
  systemError: MSG.system,
};

type Reply = { status: number; message: string; errors?: { field: string; message: string }[] };
type Status = 'MANAGED' | 'DISPOSED' | 'MISSING';
type Loan = {
  id: number;
  borrowerName: string;
  lentOn: string;
  dueOn: string | null;
  returnedOn: string | null;
  memo: string | null;
};
type Detail = {
  id: number;
  managementNo: string;
  categoryId: number;
  categoryName: string;
  maker: string | null;
  model: string | null;
  serialNo: string | null;
  size: string | null;
  resolution: string | null;
  heightAdjustable: boolean | null;
  pivot: boolean | null;
  purchasedOn: string | null;
  warrantyUntil: string | null;
  warrantyExpired: boolean;
  status: Status;
  disposedOn: string | null;
  lastConfirmedOn: string | null;
  confirmedThisMonth: boolean;
  note: string | null;
  loanStatus: 'IN_STOCK' | 'LENT';
  borrowerName: string | null;
  version: number;
  loans: Loan[];
};
type User = { id: number; name: string; email: string };

/** 今の貸出（返却日が空）と、前の貸出（返却済み） */
const CURRENT_LOAN: Loan = { id: 2, borrowerName: '山田太郎', lentOn: '2026-10-01', dueOn: null, returnedOn: null, memo: null };
const PAST_LOAN: Loan = {
  id: 1,
  borrowerName: '佐藤次郎',
  lentOn: '2026-04-01',
  dueOn: '2026-09-30',
  returnedOn: '2026-09-28',
  memo: '画面に小さな傷',
};

/** 貸出中（管理中）の備品。画面設計 11章の絵と同じ値 */
function detail(overrides: Partial<Detail> = {}): Detail {
  return {
    id: 101,
    managementNo: 'A001',
    categoryId: 1,
    categoryName: 'PC',
    maker: 'Lenovo',
    model: 'ThinkPad X1',
    serialNo: 'ABC123',
    size: null,
    resolution: null,
    heightAdjustable: null,
    pivot: null,
    purchasedOn: '2024-04-01',
    warrantyUntil: '2027-03-31',
    warrantyExpired: false,
    status: 'MANAGED',
    disposedOn: null,
    lastConfirmedOn: '2026-10-20',
    confirmedThisMonth: false,
    note: null,
    loanStatus: 'LENT',
    borrowerName: '山田太郎',
    version: 3,
    loans: [CURRENT_LOAN, PAST_LOAN],
    ...overrides,
  };
}

/** 保管中（管理中）の備品。前回の返却日は 2026-09-28 */
function inStock(overrides: Partial<Detail> = {}): Detail {
  return detail({ loanStatus: 'IN_STOCK', borrowerName: null, loans: [PAST_LOAN], ...overrides });
}

const USERS: User[] = [
  { id: 5, name: '山田太郎', email: 'yamada@example.com' },
  { id: 6, name: '山本花子', email: 'yamamoto@example.com' },
  { id: 7, name: '佐藤次郎', email: 'sato@example.com' },
];
/** G-07 は、氏名の昇順（文字コード順）で返す（API設計） */
const USERS_BY_NAME = [...USERS].sort((a, b) => (a.name < b.name ? -1 : 1));
const userLabel = (u: User) => `${u.name}（${u.email}）`;

type Mock = {
  /** C-02 の返事 */
  detail: Detail;
  /** C-06・C-07・C-08 が成功したあとの C-02 の返事（入れると、成功した時点で detail に入れ替える） */
  detailAfter: Detail | null;
  getCount: number;
  /** 画面を開いた直後の getCount（開発用の画面は React の StrictMode で、開くときに C-02 を2回呼ぶため、読み直しの回数はこの値からの増えた数で数える） */
  base: number;
  /** C-02 のパスの id（URL の文字のまま。数にすると、大きな id が丸まって、見逃すため） */
  getIds: string[];
  getReply: Reply | null;
  /** 入れると、その Promise が終わるまで C-02 の返事を出さない（1回だけ） */
  getGate: Promise<void> | null;
  /** true なら、getGate を1回で外さず、C-02 の呼び出しすべてを止める（開く時は StrictMode で2回呼ぶため） */
  getGateAll: boolean;
  /** C-06 */
  confirmCalls: string[];
  confirmReply: Reply | null;
  confirmGate: Promise<void> | null;
  /** C-05：呼ばれたクエリ（「?warningConfirmed=true」か空） */
  deleteQueries: string[];
  deleteIds: string[];
  /** 入れると、1回目（警告の確認なし）の C-05 は、警告（W00088・W00089）を返す */
  deleteWarning: string[] | null;
  /** 入れると、1回目・2回目の C-05 は、この返事（エラー）を返す */
  deleteReply: Reply | null;
  deleteConfirmedReply: Reply | null;
  deleteGate: Promise<void> | null;
  /** C-07 */
  loanIds: string[];
  loanBodies: Record<string, unknown>[];
  loanReply: Reply | null;
  loanGate: Promise<void> | null;
  /** C-08 */
  returnIds: string[];
  returnBodies: Record<string, unknown>[];
  returnReply: Reply | null;
  returnGate: Promise<void> | null;
  /** true なら、C-07・C-08・C-05 がつながらない */
  networkDown: boolean;
  /** G-07：呼ばれた keyword（なければ null。呼ばれた順） */
  userKeywords: (string | null)[];
  userReply: Reply | null;
  /** keyword ごとに、返事を出す時を決める */
  userGates: Record<string, Promise<void>>;
  /** G-07 が返す候補。keyword で絞る（氏名かメールアドレスに含む）。入れると、絞らずにこれを返す */
  userOverride: User[] | null;
  /** C-01（S-07 の一覧）が受け取った探す条件 */
  listQueries: string[];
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

/** C-07・C-08 が返す貸出履歴の1件 */
function loanResponse(body: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    id: 3,
    equipmentId: 101,
    managementNo: 'A001',
    userId: body.userId ?? 5,
    borrowerName: USERS.find((u) => u.id === body.userId)?.name ?? '山田太郎',
    lentOn: body.lentOn ?? '2026-10-01',
    dueOn: body.dueOn ?? null,
    returnedOn: body.returnedOn ?? null,
    memo: body.memo ?? null,
    ...extra,
  };
}

/** C-01 の1件 */
function summaryOf(d: Detail) {
  return {
    id: d.id,
    managementNo: d.managementNo,
    categoryName: d.categoryName,
    maker: d.maker,
    model: d.model,
    status: d.status,
    loanStatus: d.loanStatus,
    borrowerName: d.borrowerName,
    lastConfirmedOn: d.lastConfirmedOn,
    confirmedThisMonth: d.confirmedThisMonth,
  };
}

/** 備品の API（C-02・C-05・C-06・C-07・C-08）と G-07、S-07 の一覧（C-01）を差し替える。そのほか（K-01 など）は本物の Server に回す */
async function mockApis(page: Page, base: Detail = detail()): Promise<Mock> {
  const mock: Mock = {
    detail: base,
    detailAfter: null,
    getCount: 0,
    base: 0,
    getIds: [],
    getReply: null,
    getGate: null,
    getGateAll: false,
    confirmCalls: [],
    confirmReply: null,
    confirmGate: null,
    deleteQueries: [],
    deleteIds: [],
    deleteWarning: null,
    deleteReply: null,
    deleteConfirmedReply: null,
    deleteGate: null,
    loanIds: [],
    loanBodies: [],
    loanReply: null,
    loanGate: null,
    returnIds: [],
    returnBodies: [],
    returnReply: null,
    returnGate: null,
    networkDown: false,
    userKeywords: [],
    userReply: null,
    userGates: {},
    userOverride: null,
    listQueries: [],
  };
  const applyAfter = () => {
    if (mock.detailAfter) {
      mock.detail = mock.detailAfter;
    }
  };
  // C-02（GET）・C-05（DELETE）：/api/equipment/{id}
  await page.route(/\/api\/equipment\/\d+(\?.*)?$/, async (route) => {
    const method = route.request().method();
    const url = new URL(route.request().url());
    if (method === 'GET') {
      mock.getCount += 1;
      mock.getIds.push(url.pathname.split('/').pop() ?? '');
      const g = mock.getGate;
      if (g) {
        if (!mock.getGateAll) {
          mock.getGate = null;
        }
        await g;
      }
      await respond(route, mock.getReply, mock.detail);
      return;
    }
    if (method === 'DELETE') {
      mock.deleteQueries.push(url.search);
      mock.deleteIds.push(url.pathname.split('/').pop() ?? '');
      if (mock.networkDown) {
        await route.abort('failed');
        return;
      }
      await mock.deleteGate;
      const confirmed = url.searchParams.get('warningConfirmed') === 'true';
      if (!confirmed && mock.deleteReply) {
        await respond(route, mock.deleteReply, null);
      } else if (confirmed && mock.deleteConfirmedReply) {
        await respond(route, mock.deleteConfirmedReply, null);
      } else if (!confirmed && mock.deleteWarning) {
        await respond(route, null, { warning: true, messages: mock.deleteWarning });
      } else {
        await respond(route, null, null);
      }
      return;
    }
    await route.fulfill({ status: 405, body: '' });
  });
  // C-06（確認した）
  await page.route(/\/api\/equipment\/\d+\/confirmation$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    mock.confirmCalls.push(/equipment\/(\d+)\/confirmation/.exec(route.request().url())?.[1] ?? '');
    await mock.confirmGate;
    if (!mock.confirmReply) {
      applyAfter();
    }
    await respond(route, mock.confirmReply, summaryOf(mock.detail));
  });
  // C-07（貸出を登録）
  await page.route(/\/api\/equipment\/\d+\/loans$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    mock.loanIds.push(/equipment\/(\d+)\/loans/.exec(route.request().url())?.[1] ?? '');
    const body = route.request().postDataJSON() as Record<string, unknown>;
    mock.loanBodies.push(body);
    if (mock.networkDown) {
      await route.abort('failed');
      return;
    }
    await mock.loanGate;
    if (!mock.loanReply) {
      applyAfter();
    }
    await respond(route, mock.loanReply, loanResponse(body));
  });
  // C-08（返却を登録）
  await page.route(/\/api\/equipment\/\d+\/return$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    mock.returnIds.push(/equipment\/(\d+)\/return/.exec(route.request().url())?.[1] ?? '');
    const body = route.request().postDataJSON() as Record<string, unknown>;
    mock.returnBodies.push(body);
    if (mock.networkDown) {
      await route.abort('failed');
      return;
    }
    await mock.returnGate;
    if (!mock.returnReply) {
      applyAfter();
    }
    await respond(route, mock.returnReply, loanResponse(body, { lentOn: '2026-10-01' }));
  });
  // G-07（借用者の候補）
  await page.route(/\/api\/users\/options(\?.*)?$/, async (route) => {
    const keyword = new URL(route.request().url()).searchParams.get('keyword');
    mock.userKeywords.push(keyword);
    await mock.userGates[keyword ?? ''];
    const list =
      mock.userOverride ??
      USERS_BY_NAME.filter((u) => keyword === null || u.name.includes(keyword) || u.email.includes(keyword));
    await respond(route, mock.userReply, list);
  });
  // C-01（S-07 の一覧。S-07 から S-08 に来た動きを確かめるため）
  await page.route(/\/api\/equipment(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 405, body: '' });
      return;
    }
    mock.listQueries.push(new URL(route.request().url()).search);
    await respond(route, null, { items: [summaryOf(mock.detail)], page: 1, size: 50, totalCount: 1, totalPages: 1 });
  });
  return mock;
}

/** 日本時間の今日から plusDays 日あとの日付（「2026-12-14」の形） */
function japanDate(plusDays = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + plusDays * 24 * 60 * 60 * 1000));
}
/** 「2026-12-14」を、画面の「2026/12/14」の形にする */
const slashed = (iso: string) => iso.replaceAll('-', '/');

const isMobile = () => test.info().project.name === 'smartphone';

// ---- 画面の部品 ----
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const bar = (page: Page) => page.getByTestId('message-bar');
const dialog = (page: Page) => page.getByRole('dialog');
const info = (page: Page, key: string) => page.getByTestId(`info-${key}`);
/** 名前と値の1組（「メーカー」「Lenovo」の順につながった文字になる） */
const expectInfo = (page: Page, key: string, label: string, value: string) =>
  expect(info(page, key)).toHaveText(`${label}${value}`);
const dialogField = (dlg: Locator, label: string) => dlg.getByLabel(new RegExp(`^${label}\\s*\\*?$`));

/** 総務としてログインし、備品の API を差し替えて、S-08 を開く */
async function open(page: Page, base: Detail = detail(), id = base.id): Promise<Mock> {
  await loginAs(page, 'soumu');
  const mock = await mockApis(page, base);
  await page.goto(`/equipment/${id}`);
  await expect(heading(page)).toHaveText(`${base.managementNo}　${base.categoryName}`);
  mock.base = mock.getCount;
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

/**
 * 「読み直さない」ことの確かめ。読み直しが始まると、操作のボタンは押せなくなる（6章）ので、
 * 押せる状態に戻っていること（ダイアログが開いているときの後ろのボタンも含む）を待ってから、
 * 起きないことを確かめるため、届くはずの時間だけ待って、C-02 を呼んでいないことを見る。
 */
async function expectNotReloaded(page: Page, mock: Mock) {
  await expect(page.getByRole('button', { name: '編集', exact: true, includeHidden: true })).toBeEnabled();
  await page.waitForTimeout(300);
  expect(mock.getCount - mock.base).toBe(0);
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
test.describe('S-08 備品詳細（PC）', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'S-08 は PC を前提にした画面（画面一覧 7章）。見え方は「画面の大きさ」の組で、両方の大きさで確かめる');
  });

  // ---------------------------------------------------------------------------------
  test.describe('画面の表示（3章）', () => {
    test('管理中・貸出中の備品：見出し、基本情報、仕様、購入情報、状態、備考、貸出履歴が、画面設計 11章の絵のとおりに出る', async ({ page }) => {
      const mock = await open(page, detail({ note: '1階の棚' }));
      await expect(heading(page)).toHaveText('A001　PC');
      for (const title of ['基本情報', '仕様', '購入情報', '状態', '備考']) {
        await expect(page.getByRole('heading', { name: title, exact: true, level: 2 })).toBeVisible();
      }
      await expect(page.getByRole('heading', { name: '貸出履歴（新しい順）', level: 2 })).toBeVisible();
      await expectInfo(page, 'maker', 'メーカー', 'Lenovo');
      await expectInfo(page, 'model', 'モデル', 'ThinkPad X1');
      await expectInfo(page, 'serial-no', 'シリアルNo', 'ABC123');
      await expectInfo(page, 'purchased-on', '購入日', '2024/04/01');
      await expectInfo(page, 'warranty-until', '保証期日', '2027/03/31');
      await expectInfo(page, 'status', '管理状態', '管理中');
      await expectInfo(page, 'loan-status', '貸出状態', '貸出中（山田太郎）');
      await expectInfo(page, 'lent-on', '貸出日', '2026/10/01');
      await expectInfo(page, 'due-on', '返却予定日', '―');
      await expect(page.getByTestId('last-confirmed')).toHaveText('2026/10/20');
      await expect(page.getByTestId('info-note')).toHaveText('1階の棚');
      // C-02 を、画面を開いたときに、この備品の id で呼ぶ（開発用の画面は StrictMode で2回呼ぶので、回数ではなく、呼んだ id を確かめる）
      expect(mock.getCount).toBeGreaterThanOrEqual(1);
      expect(new Set(mock.getIds)).toEqual(new Set(['101']));
    });

    test('値のない項目は「―」。昇降・ピボットは、あり／なし／未設定（―）', async ({ page }) => {
      await open(page, detail({ maker: null, model: null, serialNo: null, purchasedOn: null, warrantyUntil: null, lastConfirmedOn: null, note: null }));
      for (const [key, label] of [
        ['maker', 'メーカー'],
        ['model', 'モデル'],
        ['serial-no', 'シリアルNo'],
        ['size', 'サイズ'],
        ['resolution', '解像度'],
        ['height-adjustable', '昇降'],
        ['pivot', 'ピボット'],
        ['purchased-on', '購入日'],
        ['warranty-until', '保証期日'],
      ] as const) {
        await expectInfo(page, key, label, '―');
      }
      await expect(page.getByTestId('last-confirmed')).toHaveText('―');
      await expect(page.getByTestId('info-note')).toHaveText('―');
    });

    test('昇降・ピボット：true は「あり」、false は「なし」', async ({ page }) => {
      await open(page, detail({ heightAdjustable: true, pivot: false, size: '24インチ', resolution: '1920×1080' }));
      await expectInfo(page, 'height-adjustable', '昇降', 'あり');
      await expectInfo(page, 'pivot', 'ピボット', 'なし');
      await expectInfo(page, 'size', 'サイズ', '24インチ');
      await expectInfo(page, 'resolution', '解像度', '1920×1080');
    });

    test('備考の改行は、そのまま改行して出る', async ({ page }) => {
      await open(page, detail({ note: '1行目\n2行目' }));
      const note = page.getByTestId('info-note');
      await expect(note).toHaveText('1行目\n2行目');
      // 画面に出ている文字（innerText）の中に、改行が入っている
      expect(await note.evaluate((el) => (el as HTMLElement).innerText)).toContain('1行目\n2行目');
    });

    test('保証切れ（warrantyExpired が true）のとき、保証期日の横に「保証切れ」が出る。そうでないときは出ない', async ({ page }) => {
      await open(page, detail({ warrantyUntil: '2025-03-31', warrantyExpired: true }));
      await expect(page.getByTestId('warranty-expired')).toHaveText('保証切れ');
      await expect(info(page, 'warranty-until')).toContainText('2025/03/31');
    });

    test('保証切れでないとき、「保証切れ」は出ない', async ({ page }) => {
      await open(page, detail({ warrantyExpired: false }));
      await expect(page.getByTestId('warranty-expired')).toHaveCount(0);
    });

    for (const c of [
      { name: '管理中・保管中', d: inStock(), expected: '保管中' },
      { name: '管理中・貸出中', d: detail(), expected: '貸出中（山田太郎）' },
      { name: '不明・貸出中（廃棄は貸出中にならないが、不明は貸出中になる）', d: detail({ status: 'MISSING' }), expected: '貸出中（山田太郎）' },
      { name: '不明・保管中', d: inStock({ status: 'MISSING' }), expected: '―' },
      { name: '廃棄・保管中', d: inStock({ status: 'DISPOSED', disposedOn: '2026-11-01' }), expected: '―' },
      { name: '貸出中で、借用者の氏名がない（括弧は付けない）', d: detail({ borrowerName: null }), expected: '貸出中' },
    ]) {
      test(`貸出状態の表示：${c.name} →「${c.expected}」`, async ({ page }) => {
        await open(page, c.d);
        await expectInfo(page, 'loan-status', '貸出状態', c.expected);
      });
    }

    test('管理状態の表示名：管理中・廃棄・不明', async ({ page }) => {
      const mock = await open(page, inStock({ status: 'DISPOSED', disposedOn: '2026-11-01' }));
      await expectInfo(page, 'status', '管理状態', '廃棄');
      mock.detail = detail({ status: 'MISSING' });
      await page.goto('/equipment/101');
      await expectInfo(page, 'status', '管理状態', '不明');
      mock.detail = detail();
      await page.goto('/equipment/101');
      await expectInfo(page, 'status', '管理状態', '管理中');
    });

    test('廃棄日：管理状態が廃棄のときだけ出る', async ({ page }) => {
      const mock = await open(page, inStock({ status: 'DISPOSED', disposedOn: '2026-11-01' }));
      await expectInfo(page, 'disposed-on', '廃棄日', '2026/11/01');
      mock.detail = inStock();
      await page.goto('/equipment/101');
      await expect(info(page, 'status')).toHaveText('管理状態管理中');
      await expect(info(page, 'disposed-on')).toHaveCount(0);
    });

    test('貸出日・返却予定日：貸出中は、返却日が空の貸出の値が出る。保管中は「―」', async ({ page }) => {
      const mock = await open(page, detail({ loans: [{ ...CURRENT_LOAN, lentOn: '2026-10-05', dueOn: '2026-12-31' }, PAST_LOAN] }));
      await expectInfo(page, 'lent-on', '貸出日', '2026/10/05');
      await expectInfo(page, 'due-on', '返却予定日', '2026/12/31');
      mock.detail = inStock();
      await page.goto('/equipment/101');
      await expectInfo(page, 'lent-on', '貸出日', '―');
      await expectInfo(page, 'due-on', '返却予定日', '―');
    });

    test('最終確認日：今月確認済みでないときは黄色の背景、確認済みのときは背景なし', async ({ page }) => {
      const mock = await open(page, detail({ confirmedThisMonth: false }));
      const date = page.getByTestId('last-confirmed');
      const background = () => date.evaluate((el) => getComputedStyle(el).backgroundColor);
      // 黄色：赤・緑が青より大きい（S-07 のテストと同じ見方）
      const [r = 0, g = 0, b = 0] = ((await background()).match(/[\d.]+/g) ?? []).map(Number);
      expect(r).toBeGreaterThan(b + 40);
      expect(g).toBeGreaterThan(b + 40);
      mock.detail = detail({ confirmedThisMonth: true });
      await page.goto('/equipment/101');
      await expect(page.getByTestId('last-confirmed')).toHaveText('2026/10/20');
      expect(await background()).toBe('rgba(0, 0, 0, 0)');
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('貸出履歴（3章 No.24〜30）', () => {
    test('PC は表。列は、貸出日・借用者・返却予定日・返却日・メモ。新しい順に、渡された順のまま出る', async ({ page }) => {
      await open(page);
      const table = page.getByTestId('loan-table');
      await expect(table.getByRole('columnheader')).toHaveText(['貸出日', '借用者', '返却予定日', '返却日', 'メモ']);
      const rows = page.getByTestId('loan-row');
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0).getByRole('cell')).toHaveText(['2026/10/01', '山田太郎', '―', '―', '―']);
      await expect(rows.nth(1).getByRole('cell')).toHaveText(['2026/04/01', '佐藤次郎', '2026/09/30', '2026/09/28', '画面に小さな傷']);
      await expect(page.getByTestId('loan-card')).toHaveCount(0);
    });

    test('貸出履歴が0件のとき、見出しだけを出し、表は出さない（文は足さない）', async ({ page }) => {
      await open(page, inStock({ loans: [] }));
      await expect(page.getByRole('heading', { name: '貸出履歴（新しい順）' })).toBeVisible();
      await expect(page.getByTestId('loan-table')).toHaveCount(0);
      await expect(page.getByTestId('loan-card')).toHaveCount(0);
      await expect(page.getByTestId('loan-history')).toHaveText(/^貸出履歴（新しい順）すべての履歴を見る$/);
    });

    test('5件のとき、5件とも出る', async ({ page }) => {
      const loans = [1, 2, 3, 4, 5].map((n) => ({ ...PAST_LOAN, id: n, borrowerName: `借用者${n}` }));
      await open(page, inStock({ loans }));
      await expect(page.getByTestId('loan-row')).toHaveCount(5);
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('ボタンの出し分け（3章 No.3・4・20〜22・25、6章）', () => {
    const SHOWN = (page: Page) => ({
      edit: button(page, '編集'),
      del: button(page, '削除'),
      confirm: button(page, '確認した'),
      lend: button(page, '貸出を登録'),
      ret: button(page, '返却を登録'),
      all: button(page, 'すべての履歴を見る'),
    });

    test('総務（全部の権限項目）・管理中・貸出中・今月未確認：編集・削除・確認した・返却を登録・すべての履歴を見る が出る。貸出を登録は出ない', async ({ page }) => {
      await open(page);
      const b = SHOWN(page);
      for (const k of ['edit', 'del', 'confirm', 'ret', 'all'] as const) {
        await expect(b[k]).toBeVisible();
      }
      await expect(b.lend).toHaveCount(0);
    });

    test('管理中・保管中：貸出を登録が出る。返却を登録は出ない', async ({ page }) => {
      await open(page, inStock());
      const b = SHOWN(page);
      await expect(b.lend).toBeVisible();
      await expect(b.ret).toHaveCount(0);
    });

    test('管理中で今月確認済み：確認した は出ない（編集・削除は出る）', async ({ page }) => {
      await open(page, detail({ confirmedThisMonth: true }));
      const b = SHOWN(page);
      await expect(b.confirm).toHaveCount(0);
      await expect(b.edit).toBeVisible();
      await expect(b.del).toBeVisible();
    });

    test('不明・貸出中：返却を登録は出る。確認した・貸出を登録は出ない（2026-12-16 に人が決めた）', async ({ page }) => {
      await open(page, detail({ status: 'MISSING' }));
      const b = SHOWN(page);
      await expect(b.ret).toBeVisible();
      await expect(b.confirm).toHaveCount(0);
      await expect(b.lend).toHaveCount(0);
    });

    test('不明・保管中：確認した・貸出を登録・返却を登録は、どれも出ない', async ({ page }) => {
      await open(page, inStock({ status: 'MISSING' }));
      const b = SHOWN(page);
      await expect(b.confirm).toHaveCount(0);
      await expect(b.lend).toHaveCount(0);
      await expect(b.ret).toHaveCount(0);
    });

    test('廃棄：確認した・貸出を登録・返却を登録は出ない。編集・削除は出る', async ({ page }) => {
      await open(page, inStock({ status: 'DISPOSED', disposedOn: '2026-11-01' }));
      const b = SHOWN(page);
      await expect(b.confirm).toHaveCount(0);
      await expect(b.lend).toHaveCount(0);
      await expect(b.ret).toHaveCount(0);
      await expect(b.edit).toBeVisible();
      await expect(b.del).toBeVisible();
    });

    for (const c of [
      { removed: 'EQUIPMENT_UPDATE', hidden: '編集' },
      { removed: 'EQUIPMENT_DELETE', hidden: '削除' },
      { removed: 'CONFIRM_ALL', hidden: '確認した' },
      { removed: 'LOAN_MANAGE', hidden: '返却を登録' },
      { removed: 'LOAN_HISTORY_VIEW', hidden: 'すべての履歴を見る' },
    ]) {
      test(`権限項目 ${c.removed} がないとき、「${c.hidden}」だけが出ない（画面そのものは開ける）`, async ({ page }) => {
        await loginAs(page, 'soumu');
        await withoutPermissions(page, [c.removed]);
        await mockApis(page);
        await page.goto('/equipment/101');
        await expect(heading(page)).toHaveText('A001　PC');
        await expect(button(page, c.hidden)).toHaveCount(0);
        const others = ['編集', '削除', '確認した', '返却を登録', 'すべての履歴を見る'].filter((n) => n !== c.hidden);
        for (const name of others) {
          await expect(button(page, name)).toBeVisible();
        }
      });
    }

    test('LOAN_MANAGE がないとき、保管中の備品でも「貸出を登録」は出ない', async ({ page }) => {
      await loginAs(page, 'soumu');
      await withoutPermissions(page, ['LOAN_MANAGE']);
      await mockApis(page, inStock());
      await page.goto('/equipment/101');
      await expect(heading(page)).toHaveText('A001　PC');
      await expect(button(page, '貸出を登録')).toHaveCount(0);
    });

    test('一般社員（本物のログイン）：画面は開ける。編集・削除・確認した・貸出を登録・返却を登録・すべての履歴を見る は、どれも出ない', async ({ page }) => {
      await loginAs(page, 'ippan');
      const mock = await mockApis(page);
      await page.goto('/equipment/101');
      await expect(heading(page)).toHaveText('A001　PC');
      for (const name of ['編集', '削除', '確認した', '貸出を登録', '返却を登録', 'すべての履歴を見る']) {
        await expect(button(page, name)).toHaveCount(0);
      }
      // 貸出履歴は、借用者の氏名・メモも含めて、全員に見せる（画面設計 11章）
      await expect(page.getByTestId('loan-row').first()).toContainText('山田太郎');
      await expect(page.getByTestId('loan-row').nth(1)).toContainText('画面に小さな傷');
      await expect(button(page, '< 備品一覧に戻る')).toBeVisible();
      expect(new Set(mock.getIds)).toEqual(new Set(['101']));
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('画面を開く（5章 No.1、6章）', () => {
    for (const id of ['0', 'abc', '-1', '12a', '1234567890123456789', '01']) {
      test(`URL の id が「${id}」（正の整数でない）：S-19「ページが見つかりません。」。API は呼ばない`, async ({ page }) => {
        await loginAs(page, 'soumu');
        const mock = await mockApis(page);
        await page.goto(`/equipment/${id}`);
        await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
        expect(mock.getCount).toBe(0);
      });
    }

    test('id が18桁の正の整数：読める id として、C-02 を呼ぶ', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page);
      await page.goto('/equipment/123456789012345678');
      await expect(heading(page)).toBeVisible();
      // 設計 6章：18桁までの id を読める id とする。URL の文字のまま C-02 に渡すこと
      expect(new Set(mock.getIds)).toEqual(new Set(['123456789012345678']));
    });

    test('読み込み中は、読み込み中の印（文なし）が出て、内容はまだ出ない。読み込めたら内容が出る', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page);
      const g = gate();
      mock.getGate = g.promise;
      mock.getGateAll = true;
      await page.goto('/equipment/101');
      await expect(page.getByRole('progressbar')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'A001　PC' })).toHaveCount(0);
      await expect(page.getByTestId('error-page')).toHaveCount(0);
      g.release();
      await expect(heading(page)).toHaveText('A001　PC');
      await expect(page.getByRole('progressbar')).toHaveCount(0);
    });

    test('ない備品（C-02 が 404。本物の Server）：S-19「ページが見つかりません。」', async ({ page }) => {
      await loginAs(page, 'soumu');
      await page.goto('/equipment/999999999');
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
      await expect(page.getByRole('link', { name: '最初の画面へ' })).toBeVisible();
    });

    for (const c of [
      { status: 404, kind: 'notFound', text: ERROR_PAGE.notFound },
      { status: 403, kind: 'forbidden', text: ERROR_PAGE.forbidden },
      { status: 500, kind: 'systemError', text: ERROR_PAGE.systemError },
    ]) {
      test(`C-02 の読み込みが ${c.status} で失敗：S-19「${c.text}」`, async ({ page }) => {
        await loginAs(page, 'soumu');
        const mock = await mockApis(page);
        mock.getReply = { status: c.status, message: 'エラー' };
        await page.goto('/equipment/101');
        const error = page.getByTestId('error-page');
        await expect(error).toHaveText(c.text);
        await expect(error).toHaveAttribute('data-kind', c.kind);
        await expect(heading(page)).toHaveCount(0);
      });
    }

    test('C-02 の読み込みが 401（ログインが切れた）：ログイン画面に移る', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page);
      mock.getReply = { status: 401, message: 'ログインしてください。' };
      await page.goto('/equipment/101');
      await expect(page).toHaveURL(/\/login/);
    });

    test('S-19 の「最初の画面へ」で、/（ログイン後の最初の画面）に移る', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page);
      mock.getReply = { status: 404, message: MSG.notFound };
      await page.goto('/equipment/101');
      await page.getByRole('link', { name: '最初の画面へ' }).click();
      await expect(page).toHaveURL('/equipment');
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('移る・戻る（5章 No.2・3・14、8章）', () => {
    test('「< 備品一覧に戻る」：S-07 の行を押して来たときは、前の画面（S-07）に、探す条件のまま戻る', async ({ page }) => {
      const mock = await open(page);
      await page.goto('/equipment?keyword=A00');
      await page.getByTestId('equipment-row').first().click();
      await expect(page).toHaveURL('/equipment/101');
      await expect(heading(page)).toHaveText('A001　PC');
      await button(page, '< 備品一覧に戻る').click();
      await expect(page).toHaveURL(/\/equipment\?.*keyword=A00/);
      await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
      // 探す条件のまま戻っている：C-01 に keyword=A00 を渡し、検索欄にも A00 が残る
      await expect.poll(() => mock.listQueries.at(-1) ?? '').toContain('keyword=A00');
      await expect(page.getByPlaceholder('管理番号・メーカー・モデル・シリアルNo・借用者で探す')).toHaveValue('A00');
    });

    test('「< 備品一覧に戻る」：この画面のアドレスを直接開いたときは、S-07（/equipment）に移る', async ({ page }) => {
      await open(page);
      await button(page, '< 備品一覧に戻る').click();
      await expect(page).toHaveURL('/equipment');
      await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
    });

    test('「編集」：S-09（/equipment/101/edit）に移る', async ({ page }) => {
      await open(page);
      await button(page, '編集').click();
      await expect(page).toHaveURL('/equipment/101/edit');
      await expect(page.getByRole('heading', { name: '備品登録・編集' })).toBeVisible();
    });

    test('「すべての履歴を見る」：S-10 に、この管理番号で絞り込んで移る（/loans?managementNo=A001）', async ({ page }) => {
      // D-01（S-10 の一覧）は、中身を見ないので、空の一覧を返す
      const loanQueries: string[] = [];
      await page.route(/\/api\/loans(\?.*)?$/, async (route) => {
        loanQueries.push(new URL(route.request().url()).search);
        await route.fulfill({
          json: { status: 200, message: '', data: { items: [], page: 1, size: 50, totalCount: 0, totalPages: 0 }, errors: null },
        });
      });
      await open(page);
      await button(page, 'すべての履歴を見る').click();
      await expect(page).toHaveURL('/loans?managementNo=A001');
      await expect(page.getByRole('heading', { name: '貸出履歴' })).toBeVisible();
      // 見出しは読み込みの前から出ているので、D-01 が呼ばれるのを待つ
      // 開発用の画面は StrictMode で、読み込みが2回呼ばれることがある。呼び出しの中身が、すべて同じであることを確かめる
      await expect.poll(() => [...new Set(loanQueries)]).toEqual(['?managementNo=A001']);
    });

    test('管理番号に URL で使えない文字があるときも、管理番号は符号化して渡す', async ({ page }) => {
      await open(page, detail({ managementNo: 'A&B 1' }));
      await button(page, 'すべての履歴を見る').click();
      await expect(page).toHaveURL('/loans?managementNo=A%26B%201');
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('「確認した」（5章 No.4、9章）', () => {
    test('押すと C-06 を呼ぶ（確認のダイアログは出ない）。成功：帯「確認しました（A001）」。C-02 を読み直し、「確認した」が消え、最終確認日の黄色が消える', async ({ page }) => {
      const mock = await open(page);
      mock.detailAfter = detail({ confirmedThisMonth: true, lastConfirmedOn: japanDate() });
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.confirmed('A001'));
      expect(mock.confirmCalls).toEqual(['101']);
      await expect(dialog(page)).toHaveCount(0);
      await expect(page.getByTestId('last-confirmed')).toHaveText(slashed(japanDate()));
      expect(await page.getByTestId('last-confirmed').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
      await expect(button(page, '確認した')).toHaveCount(0);
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('C-06 の返事を待つ間は、押したボタンも、ほかのボタン（編集・削除・返却を登録・すべての履歴を見る）も押せない', async ({ page }) => {
      const mock = await open(page);
      const g = gate();
      mock.confirmGate = g.promise;
      mock.detailAfter = detail({ confirmedThisMonth: true });
      await button(page, '確認した').click();
      for (const name of ['確認した', '編集', '削除', '返却を登録', 'すべての履歴を見る']) {
        await expect(button(page, name)).toBeDisabled();
      }
      g.release();
      await expect(bar(page)).toHaveText(MSG.confirmed('A001'));
      for (const name of ['編集', '削除', '返却を登録', 'すべての履歴を見る']) {
        await expect(button(page, name)).toBeEnabled();
      }
      expect(mock.confirmCalls).toHaveLength(1);
    });

    test('読み直しの間は、今の内容を出したまま、操作のボタンを押せない。読み込み中の印は出さない', async ({ page }) => {
      const mock = await open(page);
      mock.detailAfter = detail({ confirmedThisMonth: true });
      const g = gate();
      // 確認が成功したあとの、読み直し（2回目の C-02）の返事を止めておく
      mock.getGate = g.promise;
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.confirmed('A001'));
      await expect(heading(page)).toHaveText('A001　PC');
      await expect(page.getByRole('progressbar')).toHaveCount(0);
      for (const name of ['編集', '削除', '返却を登録', 'すべての履歴を見る']) {
        await expect(button(page, name)).toBeDisabled();
      }
      g.release();
      await expect(button(page, '編集')).toBeEnabled();
      await expect(button(page, '確認した')).toHaveCount(0);
    });

    test('成功したあとの読み直しが 500 で失敗：S-19（システムの不具合）が出る。成功の帯は出ている', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = null;
      mock.detailAfter = detail({ confirmedThisMonth: true });
      mock.getReply = { status: 500, message: MSG.system };
      await button(page, '確認した').click();
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'systemError');
      await expect(bar(page)).toHaveText(MSG.confirmed('A001'));
    });

    test('400（管理中でなくなった）：赤の帯にサーバーの文を出し、画面を読み直す', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 400, message: MSG.notManaged };
      mock.detail = detail({ status: 'MISSING' });
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.notManaged);
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(info(page, 'status')).toHaveText('管理状態不明');
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('404（備品が消された）：赤の帯「対象が見つかりません。」を出し、読み直して S-19 になる', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 404, message: MSG.notFound };
      // 読み直しの C-02 も 404 にする
      mock.getReply = { status: 404, message: MSG.notFound };
      await button(page, '確認した').click();
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
      await expect(bar(page)).toHaveText(MSG.notFound);
    });

    test('403（権限を外された）：赤の帯「この操作を行う権限がありません。」。画面は読み直さない', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 403, message: MSG.forbidden };
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.forbidden);
      await expectNotReloaded(page, mock);
      await expect(button(page, '確認した')).toBeEnabled();
    });

    test('500：赤の帯に、サーバーの文を出す。画面は読み直さず、もう一度押せる', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 500, message: MSG.system };
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.system);
      await expectNotReloaded(page, mock);
      await expect(button(page, '確認した')).toBeEnabled();
    });

    test('401（途中でログインが切れた）：ログイン画面に移る', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 401, message: 'ログインしてください。' };
      await button(page, '確認した').click();
      await expect(page).toHaveURL(/\/login/);
    });

    test('押したら、前の帯をすぐ消す（返事を待つ間も、前の帯は出ていない）', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 500, message: MSG.system };
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.system);
      // 次は、返事を止めておく。止めている間に、前の赤の帯が消えていること
      const g = gate();
      mock.confirmGate = g.promise;
      mock.confirmReply = null;
      mock.detailAfter = detail({ confirmedThisMonth: true });
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveCount(0);
      g.release();
      await expect(bar(page)).toHaveText(MSG.confirmed('A001'));
    });

    test('503（操作が重なった）：赤の帯にサーバーの文を出す。読み直さず、もう一度押せる', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 503, message: MSG.busy };
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.busy);
      await expectNotReloaded(page, mock);
      await expect(button(page, '確認した')).toBeEnabled();
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('貸出を登録（5章 No.5〜7）', () => {
    const openLend = async (page: Page, base: Detail = inStock()) => {
      const mock = await open(page, base);
      await button(page, '貸出を登録').click();
      await expect(dialog(page)).toBeVisible();
      return { mock, dlg: dialog(page) };
    };

    test('ダイアログ：名前「貸出を登録」、貸出する備品の行、借用者（未選択）・貸出日（今日）・返却予定日（空）、キャンセル、実行ボタン「貸出を登録」', async ({ page }) => {
      const { dlg } = await openLend(page);
      await expect(dlg.getByRole('heading', { name: '貸出を登録' })).toBeVisible();
      await expect(dlg).toContainText('貸出する備品　A001　PC　Lenovo ThinkPad X1');
      await expect(dlg.getByLabel(/^借用者/)).toHaveValue('');
      await expect(dialogField(dlg, '貸出日')).toHaveValue(japanDate());
      await expect(dialogField(dlg, '返却予定日')).toHaveValue('');
      await expect(dlg.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible();
      await expect(dlg.getByRole('button', { name: '貸出を登録', exact: true })).toBeVisible();
    });

    test('貸出する備品の行：メーカー・モデルがないときは、管理番号と種別名だけ', async ({ page }) => {
      const { dlg } = await openLend(page, inStock({ maker: null, model: null }));
      await expect(dlg).toContainText('貸出する備品　A001　PC');
      await expect(dlg).not.toContainText('Lenovo');
    });

    test('日付の欄の範囲：貸出日は今日まで、返却予定日は貸出日から、年は4桁（9999-12-31 まで）', async ({ page }) => {
      const { dlg } = await openLend(page);
      await expect(dialogField(dlg, '貸出日')).toHaveAttribute('max', japanDate());
      await expect(dialogField(dlg, '返却予定日')).toHaveAttribute('min', japanDate());
      await expect(dialogField(dlg, '返却予定日')).toHaveAttribute('max', '9999-12-31');
      await dialogField(dlg, '貸出日').fill('2026-12-01');
      await expect(dialogField(dlg, '返却予定日')).toHaveAttribute('min', '2026-12-01');
    });

    test('キャンセル：何も送らず、ダイアログが閉じる。開き直すと、最初の値に戻っている', async ({ page }) => {
      const { mock, dlg } = await openLend(page);
      await dialogField(dlg, '返却予定日').fill(japanDate(10));
      await pickBorrower(page, dlg, USERS[0]);
      await dlg.getByRole('button', { name: 'キャンセル', exact: true }).click();
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.loanBodies).toEqual([]);
      await button(page, '貸出を登録').click();
      await expect(dialogField(dialog(page), '返却予定日')).toHaveValue('');
      await expect(dialog(page).getByLabel(/^借用者/)).toHaveValue('');
    });

    test('窓の外を押すと、ダイアログが閉じる（処理中でないとき）', async ({ page }) => {
      const { mock } = await openLend(page);
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.loanBodies).toEqual([]);
    });

    test('「貸出を登録」を押してダイアログを開くとき、前の帯を消す', async ({ page }) => {
      const mock = await open(page, inStock());
      mock.confirmReply = { status: 500, message: MSG.system };
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.system);
      await button(page, '貸出を登録').click();
      await expect(dialog(page)).toBeVisible();
      await expect(bar(page)).toHaveCount(0);
    });

    test('実行ボタンを押したら、前の帯をすぐ消す（返事を待つ間も、前の帯は出ていない）', async ({ page }) => {
      const { mock, dlg } = await openLend(page);
      await pickBorrower(page, dlg, USERS[0]);
      mock.loanReply = { status: 503, message: MSG.busy };
      await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.busy);
      const g = gate();
      mock.loanGate = g.promise;
      mock.loanReply = null;
      await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
      await expect(bar(page)).toHaveCount(0);
      g.release();
      await expect(bar(page)).toHaveText(MSG.lent('A001'));
    });

    test('入力に誤りがあるときも、実行ボタンを押したら、前の帯を消す', async ({ page }) => {
      const { mock, dlg } = await openLend(page);
      await pickBorrower(page, dlg, USERS[0]);
      mock.loanReply = { status: 503, message: MSG.busy };
      await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.busy);
      await dialogField(dlg, '貸出日').fill(japanDate(1));
      await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
      await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
      await expect(bar(page)).toHaveCount(0);
    });

    // ---- 借用者の候補（G-07。5章 No.6、10章 No.5） ----
    test.describe('借用者の候補', () => {
      test('欄を最初に開いたとき、keyword なしで G-07 を呼び、候補を「氏名（メールアドレス）」の形で出す（G-07 が返す順）', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await dlg.getByLabel(/^借用者/).click();
        await expect(page.getByRole('option')).toHaveText(USERS_BY_NAME.map(userLabel));
        expect(mock.userKeywords).toEqual([null]);
      });

      test('文字を打つと、打ち終わって少し待ってから、その文字（前後の空白を取り除いたもの）を keyword にして1回だけ読み、候補が入れ替わる', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        const input = dlg.getByLabel(/^借用者/);
        await input.pressSequentially('  山田  ');
        await expect(page.getByRole('option')).toHaveText([userLabel(USERS[0])]);
        // 打っている間は読まず、打ち終わってから1回だけ読む
        expect(mock.userKeywords).toEqual(['山田']);
      });

      test('候補を選ぶと、その人が欄に入り、選んだことでは読み直さない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await dlg.getByLabel(/^借用者/).pressSequentially('山');
        await expect(page.getByRole('option')).toHaveCount(2);
        await page.getByRole('option', { name: userLabel(USERS[1]), exact: true }).click();
        await expect(dlg.getByLabel(/^借用者/)).toHaveValue(userLabel(USERS[1]));
        // 読み直しが（300ミリ秒の待ちのあとに）起きないことを確かめるため、待ち時間より長く待つ
        await page.waitForTimeout(700);
        expect(mock.userKeywords).toEqual(['山']);
      });

      test('古い返事は捨てる：先に頼んだ keyword の返事があとから来ても、最後に頼んだ keyword の返事だけを使う', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        const slow = gate();
        mock.userGates['山'] = slow.promise;
        const input = dlg.getByLabel(/^借用者/);
        await input.pressSequentially('山');
        await expect.poll(() => mock.userKeywords).toEqual(['山']);
        await input.pressSequentially('田');
        await expect(page.getByRole('option')).toHaveText([userLabel(USERS[0])]);
        // 古い返事（山）を出させる。出し終えたあとも、候補は新しい返事（山田）のままであること
        const late = page.waitForResponse(/\/api\/users\/options\?keyword=%E5%B1%B1$/);
        slow.release();
        await late;
        await page.waitForTimeout(200);
        await expect(page.getByRole('option')).toHaveText([userLabel(USERS[0])]);
      });

      test('欄の入力は100文字まで（maxlength）。それ以上は入らない', async ({ page }) => {
        const { dlg } = await openLend(page);
        const input = dlg.getByLabel(/^借用者/);
        await expect(input).toHaveAttribute('maxlength', '100');
        // 101文字を打っても、100文字までしか入らない
        await input.pressSequentially('あ'.repeat(101));
        await expect(input).toHaveValue('あ'.repeat(100));
      });

      test('候補が0件のとき、候補の窓は開かない。MUI の初期の英語の文（No options など）も出ない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.userOverride = [];
        // 返事が届いて、画面が描き直されたあとで確かめる
        const answered = page.waitForResponse(/\/api\/users\/options\?keyword=zzz/);
        await dlg.getByLabel(/^借用者/).pressSequentially('zzz');
        await answered;
        await expect.poll(() => mock.userKeywords).toEqual(['zzz']);
        await page.waitForTimeout(200);
        await expect(page.getByRole('listbox')).toHaveCount(0);
        for (const text of ['No options', 'Loading', 'Open', 'Close', 'Clear']) {
          await expect(page.getByText(text, { exact: false })).toHaveCount(0);
        }
        await expect(dlg.getByRole('button', { name: /Open|Close|Clear/ })).toHaveCount(0);
      });

      test('開く・消すボタンは出ない（MUI の初期のボタンは付けない）', async ({ page }) => {
        const { dlg } = await openLend(page);
        await expect(dlg.getByTitle(/Open|Close|Clear/)).toHaveCount(0);
        await pickBorrower(page, dlg, USERS[1]);
        await expect(dlg.getByTitle(/Open|Close|Clear/)).toHaveCount(0);
      });

      test('選んだあとの選び直しは、欄の文字を消して打ち直す。あとから選んだ人が送られる', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[1]);
        await pickBorrower(page, dlg, USERS[0]);
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies[0].userId).toBe(5);
      });

      for (const c of [
        { status: 403, message: MSG.forbidden },
        { status: 500, message: MSG.system },
      ]) {
        test(`G-07 が ${c.status} で失敗：赤の帯にサーバーの文を出す。ダイアログは開いたまま、候補は空`, async ({ page }) => {
          const { mock, dlg } = await openLend(page);
          mock.userReply = c;
          await dlg.getByLabel(/^借用者/).click();
          await expect(bar(page)).toHaveText(c.message);
          await expect(dialog(page)).toBeVisible();
          await expect(page.getByRole('listbox')).toHaveCount(0);
        });
      }
    });

    // ---- 入力チェック（4章。実行ボタンを押したときに確かめる） ----
    test.describe('入力チェック', () => {
      const submit = (dlg: Locator) => dlg.getByRole('button', { name: '貸出を登録', exact: true });

      test('借用者を選んでいない：「借用者を選んでください」を借用者の欄の下に出し、送らない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await submit(dlg).click();
        await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription(MSG.noBorrower);
        expect(mock.loanBodies).toEqual([]);
        await expect(dialog(page)).toBeVisible();
      });

      test('貸出日が空：「貸出日は今日以前の日付を入力してください」', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill('');
        await submit(dlg).click();
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
        expect(mock.loanBodies).toEqual([]);
      });

      test('貸出日が明日：「貸出日は今日以前の日付を入力してください」。今日は通る', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill(japanDate(1));
        await submit(dlg).click();
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
        expect(mock.loanBodies).toEqual([]);
        await dialogField(dlg, '貸出日').fill(japanDate());
        await submit(dlg).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies).toHaveLength(1);
      });

      test('貸出日が前回の返却日（2026/09/28）より前：「貸出日は、前回の返却日（2026/09/28）以降にしてください」。返却日と同じ日は通る', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill('2026-09-27');
        await submit(dlg).click();
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnBeforePrevious('2026/09/28'));
        expect(mock.loanBodies).toEqual([]);
        await dialogField(dlg, '貸出日').fill('2026-09-28');
        await submit(dlg).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies[0].lentOn).toBe('2026-09-28');
      });

      test('前回の返却日がない（貸出履歴が0件）：過去の日付でも、貸出日の誤りにならない', async ({ page }) => {
        const { mock, dlg } = await openLend(page, inStock({ loans: [] }));
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill('2020-01-01');
        await submit(dlg).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies[0].lentOn).toBe('2020-01-01');
      });

      test('貸出日が今日より後で、前回の返却日より前でもあるとき：1つの欄に1つの文だけ。今日以前の文が先', async ({ page }) => {
        const { dlg } = await openLend(page, inStock({ loans: [{ ...PAST_LOAN, returnedOn: japanDate(3) }] }));
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill(japanDate(1));
        await submit(dlg).click();
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
      });

      test('返却予定日が貸出日より前：「返却予定日は貸出日以降の日付を入力してください」。同じ日は通る。空は任意', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill('2026-12-01');
        await dialogField(dlg, '返却予定日').fill('2026-11-30');
        await submit(dlg).click();
        await expect(dialogField(dlg, '返却予定日')).toHaveAccessibleDescription(MSG.dueOnInvalid);
        expect(mock.loanBodies).toEqual([]);
        await dialogField(dlg, '返却予定日').fill('2026-12-01');
        await submit(dlg).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies[0]).toEqual({ userId: 5, lentOn: '2026-12-01', dueOn: '2026-12-01' });
      });

      test('誤りのある欄は、まとめてすべて出す（借用者・貸出日・返却予定日）。送らない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await dialogField(dlg, '貸出日').fill(japanDate(1));
        await dialogField(dlg, '返却予定日').fill(japanDate());
        await submit(dlg).click();
        await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription(MSG.noBorrower);
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
        await expect(dialogField(dlg, '返却予定日')).toHaveAccessibleDescription(MSG.dueOnInvalid);
        expect(mock.loanBodies).toEqual([]);
      });

      test('人がその欄を直したら、その欄の誤りの文は消える（ほかの欄の文は残る）', async ({ page }) => {
        const { dlg } = await openLend(page);
        await dialogField(dlg, '貸出日').fill(japanDate(1));
        await submit(dlg).click();
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnInvalid);
        await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription(MSG.noBorrower);
        await dialogField(dlg, '貸出日').fill(japanDate());
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription('');
        await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription(MSG.noBorrower);
        await pickBorrower(page, dlg, USERS[0]);
        await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription('');
      });

      test('貸出日を途中までしか入れていない（日付として読めない）：貸出日の誤りの文が出て、送らない。入れ切ると消える', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        const lentOn = dialogField(dlg, '貸出日');
        await lentOn.fill('');
        await lentOn.focus();
        await page.keyboard.type('12');
        await expect(lentOn).toHaveValue('');
        expect(await lentOn.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);
        await submit(dlg).click();
        await expect(lentOn).toHaveAccessibleDescription(MSG.lentOnInvalid);
        expect(mock.loanBodies).toEqual([]);
        await lentOn.fill(japanDate());
        await expect(lentOn).toHaveAccessibleDescription('');
      });

      test('返却予定日を途中までしか入れていないときも、返却予定日の誤りの文が出て、送らない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        const dueOn = dialogField(dlg, '返却予定日');
        await dueOn.focus();
        await page.keyboard.type('12');
        await expect(dueOn).toHaveValue('');
        await submit(dlg).click();
        await expect(dueOn).toHaveAccessibleDescription(MSG.dueOnInvalid);
        expect(mock.loanBodies).toEqual([]);
      });
    });

    // ---- 送る値・成功 ----
    test.describe('登録する', () => {
      test('借用者を選び、貸出日・返却予定日を入れて押すと、C-07 に userId・lentOn・dueOn を送る。成功：ダイアログが閉じ、帯「貸出を登録しました（A001）」。C-02 を読み直し、貸出中になる', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.detailAfter = detail({ loans: [{ ...CURRENT_LOAN, lentOn: japanDate(), dueOn: japanDate(7) }, PAST_LOAN] });
        await pickBorrower(page, dlg, USERS[1]);
        await dialogField(dlg, '返却予定日').fill(japanDate(7));
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        await expect(bar(page)).toHaveAttribute('role', 'status');
        await expect(dialog(page)).toHaveCount(0);
        expect(mock.loanBodies).toEqual([{ userId: 6, lentOn: japanDate(), dueOn: japanDate(7) }]);
        expect(mock.loanIds).toEqual(['101']);
        await expectInfo(page, 'loan-status', '貸出状態', '貸出中（山田太郎）');
        await expectInfo(page, 'lent-on', '貸出日', slashed(japanDate()));
        await expectInfo(page, 'due-on', '返却予定日', slashed(japanDate(7)));
        await expect(button(page, '返却を登録')).toBeVisible();
        await expect(button(page, '貸出を登録')).toHaveCount(0);
        await expect.poll(() => mock.getCount - mock.base).toBe(1);
      });

      test('返却予定日を入れないと、dueOn は null で送る', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await pickBorrower(page, dlg, USERS[0]);
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies).toEqual([{ userId: 5, lentOn: japanDate(), dueOn: null }]);
      });

      test('帯の管理番号は、C-07 が返した managementNo を使う', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        await page.unroute(/\/api\/equipment\/\d+\/loans$/);
        await page.route(/\/api\/equipment\/\d+\/loans$/, async (route) => {
          mock.loanBodies.push(route.request().postDataJSON() as Record<string, unknown>);
          await respond(route, null, loanResponse({}, { managementNo: 'Z999' }));
        });
        await pickBorrower(page, dlg, USERS[0]);
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(bar(page)).toHaveText(MSG.lent('Z999'));
      });

      test('返事を待つ間は、実行ボタンもキャンセルも押せず、窓の外を押しても閉じない。1回だけ送る', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        const g = gate();
        mock.loanGate = g.promise;
        await pickBorrower(page, dlg, USERS[0]);
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(dlg.getByRole('button', { name: '貸出を登録', exact: true })).toBeDisabled();
        await expect(dlg.getByRole('button', { name: 'キャンセル', exact: true })).toBeDisabled();
        await page.mouse.click(5, 5);
        await expect(dialog(page)).toBeVisible();
        expect(mock.loanBodies).toHaveLength(1);
        g.release();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        await expect(dialog(page)).toHaveCount(0);
        expect(mock.loanBodies).toHaveLength(1);
      });
    });

    // ---- 失敗（9.2） ----
    test.describe('失敗したとき', () => {
      const fillAndSubmit = async (page: Page, dlg: Locator) => {
        await pickBorrower(page, dlg, USERS[0]);
        await dialogField(dlg, '貸出日').fill(japanDate(-1));
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
      };

      test('400（入力の誤り。errors に欄の名前あり）：その欄のすぐ下にサーバーの文を出す。ダイアログは開いたまま、入力は消えない。読み直さない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = {
          status: 400,
          message: '入力内容に誤りがあります。',
          errors: [
            { field: 'userId', message: MSG.noBorrower },
            { field: 'lentOn', message: MSG.lentOnBeforePrevious('2026/09/28') },
            { field: 'dueOn', message: MSG.dueOnInvalid },
          ],
        };
        await fillAndSubmit(page, dlg);
        await expect(dlg.getByLabel(/^借用者/)).toHaveAccessibleDescription(MSG.noBorrower);
        await expect(dialogField(dlg, '貸出日')).toHaveAccessibleDescription(MSG.lentOnBeforePrevious('2026/09/28'));
        await expect(dialogField(dlg, '返却予定日')).toHaveAccessibleDescription(MSG.dueOnInvalid);
        await expect(dialog(page)).toBeVisible();
        await expect(dialogField(dlg, '貸出日')).toHaveValue(japanDate(-1));
        await expect(dlg.getByLabel(/^借用者/)).toHaveValue(userLabel(USERS[0]));
        await expectNotReloaded(page, mock);
      });

      test('400（errors に、入力欄にない名前だけ）：「そのほか」と同じ。赤の帯にサーバーの文を出し、ダイアログを閉じて、読み直す', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 400, message: '入力内容に誤りがあります。', errors: [{ field: 'unknownField', message: '知らない欄の誤り' }] };
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText('入力内容に誤りがあります。');
        await expect(dialog(page)).toHaveCount(0);
        await expect.poll(() => mock.getCount - mock.base).toBe(1);
      });

      test('400（そのほか。管理中でなくなった）：赤の帯にサーバーの文を出し、ダイアログを閉じて、画面を読み直す', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        const message = '管理中でない備品は貸し出せません。';
        mock.loanReply = { status: 400, message };
        mock.detail = inStock({ status: 'MISSING' });
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText(message);
        await expect(bar(page)).toHaveAttribute('role', 'alert');
        await expect(dialog(page)).toHaveCount(0);
        await expect(info(page, 'status')).toHaveText('管理状態不明');
        await expect(button(page, '貸出を登録')).toHaveCount(0);
        await expect.poll(() => mock.getCount - mock.base).toBe(1);
      });

      test('409（ほかの人が先に貸し出した）：赤の帯に「この備品はすでに貸し出されています」を出し、ダイアログを閉じて、画面を読み直す（貸出中になる）', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 409, message: MSG.alreadyLent };
        mock.detail = detail();
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText(MSG.alreadyLent);
        await expect(dialog(page)).toHaveCount(0);
        await expectInfo(page, 'loan-status', '貸出状態', '貸出中（山田太郎）');
        await expect.poll(() => mock.getCount - mock.base).toBe(1);
      });

      test('404（備品が消された）：赤の帯「対象が見つかりません。」を出し、ダイアログを閉じて、読み直して S-19 になる', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 404, message: MSG.notFound };
        mock.getReply = null;
        await pickBorrower(page, dlg, USERS[0]);
        mock.getReply = { status: 404, message: MSG.notFound };
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
        await expect(bar(page)).toHaveText(MSG.notFound);
        await expect(dialog(page)).toHaveCount(0);
      });

      test('403（権限を外された）：赤の帯「この操作を行う権限がありません。」を出し、ダイアログを閉じる。読み直さない', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 403, message: MSG.forbidden };
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText(MSG.forbidden);
        await expect(dialog(page)).toHaveCount(0);
        await expectNotReloaded(page, mock);
      });

      test('503（操作が重なった）：赤の帯にサーバーの文を出す。ダイアログは開いたまま、入力は消えず、もう一度押せる', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 503, message: MSG.busy };
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText(MSG.busy);
        await expect(dialog(page)).toBeVisible();
        await expect(dialogField(dlg, '貸出日')).toHaveValue(japanDate(-1));
        await expectNotReloaded(page, mock);
        mock.loanReply = null;
        await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
        await expect(bar(page)).toHaveText(MSG.lent('A001'));
        expect(mock.loanBodies).toHaveLength(2);
      });

      test('500：赤の帯「問題が発生しました。…」を出す。ダイアログは開いたまま', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 500, message: MSG.system };
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText(MSG.system);
        await expect(dialog(page)).toBeVisible();
        await expectNotReloaded(page, mock);
      });

      test('つながらない：赤の帯「問題が発生しました。…」を出す。ダイアログは開いたまま、もう一度押せる', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.networkDown = true;
        await fillAndSubmit(page, dlg);
        await expect(bar(page)).toHaveText(MSG.system);
        await expect(dialog(page)).toBeVisible();
        await expect(dlg.getByRole('button', { name: '貸出を登録', exact: true })).toBeEnabled();
      });

      test('401（途中でログインが切れた）：ログイン画面に移る', async ({ page }) => {
        const { mock, dlg } = await openLend(page);
        mock.loanReply = { status: 401, message: 'ログインしてください。' };
        await fillAndSubmit(page, dlg);
        await expect(page).toHaveURL(/\/login/);
      });
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('返却を登録（5章 No.8・9）', () => {
    const openReturn = async (page: Page, base: Detail = detail()) => {
      const mock = await open(page, base);
      await button(page, '返却を登録').click();
      await expect(dialog(page)).toBeVisible();
      return { mock, dlg: dialog(page) };
    };
    const submit = (dlg: Locator) => dlg.getByRole('button', { name: '返却を登録', exact: true });

    test('ダイアログ：名前「返却を登録」、返却する備品の行（借用者つき）、返却日（今日）・メモ（空）、キャンセル、実行ボタン「返却を登録」', async ({ page }) => {
      const { dlg } = await openReturn(page);
      await expect(dlg.getByRole('heading', { name: '返却を登録' })).toBeVisible();
      await expect(dlg).toContainText('返却する備品　A001　PC　Lenovo ThinkPad X1　借用者　山田太郎');
      await expect(dialogField(dlg, '返却日')).toHaveValue(japanDate());
      await expect(dialogField(dlg, 'メモ')).toHaveValue('');
      await expect(dlg.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible();
      await expect(submit(dlg)).toBeVisible();
    });

    test('返却日の欄の範囲：貸出日（2026-10-01）から今日まで、メモは2行の欄', async ({ page }) => {
      const { dlg } = await openReturn(page);
      await expect(dialogField(dlg, '返却日')).toHaveAttribute('min', '2026-10-01');
      await expect(dialogField(dlg, '返却日')).toHaveAttribute('max', japanDate());
      // メモは複数行の欄（2行）
      expect(await dialogField(dlg, 'メモ').evaluate((el) => el.tagName)).toBe('TEXTAREA');
      expect(await dialogField(dlg, 'メモ').evaluate((el) => (el as HTMLTextAreaElement).rows)).toBe(2);
    });

    test('貸出中なのに、今の貸出が見つからないとき（起きない）：返却日の min を付けず、貸出日より前の日も、確かめずに API へ送る（サーバーの答えに任せる。設計 3章）', async ({ page }) => {
      const { mock, dlg } = await openReturn(page, detail({ loans: [PAST_LOAN] }));
      await expect(dialogField(dlg, '返却日')).not.toHaveAttribute('min', /.+/);
      await dialogField(dlg, '返却日').fill('2000-01-01');
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies).toEqual([{ returnedOn: '2000-01-01', memo: null }]);
    });

    test('借用者の氏名がないときは、借用者の行は出さない', async ({ page }) => {
      const { dlg } = await openReturn(page, detail({ borrowerName: null }));
      await expect(dlg).toContainText('返却する備品　A001　PC　Lenovo ThinkPad X1');
      await expect(dlg).not.toContainText('借用者');
    });

    test('不明の備品でも、貸出中なら、返却を登録できる', async ({ page }) => {
      const { mock, dlg } = await openReturn(page, detail({ status: 'MISSING' }));
      mock.detailAfter = detail({ status: 'MISSING', loanStatus: 'IN_STOCK', borrowerName: null, loans: [{ ...CURRENT_LOAN, returnedOn: japanDate() }, PAST_LOAN] });
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies).toEqual([{ returnedOn: japanDate(), memo: null }]);
      await expectInfo(page, 'loan-status', '貸出状態', '―');
    });

    test('キャンセル：何も送らず閉じる。開き直すと、最初の値に戻っている', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, 'メモ').fill('入力途中');
      await dlg.getByRole('button', { name: 'キャンセル', exact: true }).click();
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.returnBodies).toEqual([]);
      await button(page, '返却を登録').click();
      await expect(dialogField(dialog(page), 'メモ')).toHaveValue('');
    });

    test('窓の外を押すと閉じる（処理中でないとき）', async ({ page }) => {
      const { mock } = await openReturn(page);
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.returnBodies).toEqual([]);
    });

    // ---- 入力チェック ----
    test('返却日が空：「返却日は今日以前の日付を入力してください」。送らない', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, '返却日').fill('');
      await submit(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      expect(mock.returnBodies).toEqual([]);
      await expect(dialog(page)).toBeVisible();
    });

    test('返却日が明日：「返却日は今日以前の日付を入力してください」。今日は通る', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, '返却日').fill(japanDate(1));
      await submit(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      expect(mock.returnBodies).toEqual([]);
      await dialogField(dlg, '返却日').fill(japanDate());
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
    });

    test('返却日が貸出日（2026/10/01）より前：「返却日は貸出日（2026/10/01）以降にしてください」。貸出日と同じ日は通る', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, '返却日').fill('2026-09-30');
      await submit(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnBeforeLent('2026/10/01'));
      expect(mock.returnBodies).toEqual([]);
      await dialogField(dlg, '返却日').fill('2026-10-01');
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies[0].returnedOn).toBe('2026-10-01');
    });

    test('返却日が今日より後で、貸出日より前でもあるとき：1つの欄に1つの文だけ。今日以前の文が先（貸出日が未来のとき）', async ({ page }) => {
      const { dlg } = await openReturn(page, detail({ loans: [{ ...CURRENT_LOAN, lentOn: japanDate(5) }] }));
      await dialogField(dlg, '返却日').fill(japanDate(1));
      await submit(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnInvalid);
    });

    test('メモは200文字まで：200文字は通り、201文字は「メモは200文字以内で入力してください」', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, 'メモ').fill('あ'.repeat(201));
      await submit(dlg).click();
      await expect(dialogField(dlg, 'メモ')).toHaveAccessibleDescription(MSG.memoTooLong);
      expect(mock.returnBodies).toEqual([]);
      await dialogField(dlg, 'メモ').fill('あ'.repeat(200));
      await expect(dialogField(dlg, 'メモ')).toHaveAccessibleDescription('');
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies[0].memo).toBe('あ'.repeat(200));
    });

    test('メモは、前後の空白を取り除いてから数える：前後に空白があって201文字になるものは通る', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, 'メモ').fill(`  ${'あ'.repeat(200)}  `);
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies[0].memo).toBe('あ'.repeat(200));
    });

    test('誤りのある欄は、まとめてすべて出す（返却日・メモ）。送らない', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, '返却日').fill(japanDate(1));
      await dialogField(dlg, 'メモ').fill('あ'.repeat(201));
      await submit(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      await expect(dialogField(dlg, 'メモ')).toHaveAccessibleDescription(MSG.memoTooLong);
      expect(mock.returnBodies).toEqual([]);
    });

    test('人がその欄を直したら、その欄の誤りの文は消える', async ({ page }) => {
      const { dlg } = await openReturn(page);
      await dialogField(dlg, '返却日').fill(japanDate(1));
      await dialogField(dlg, 'メモ').fill('あ'.repeat(201));
      await submit(dlg).click();
      await dialogField(dlg, '返却日').fill(japanDate());
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription('');
      await expect(dialogField(dlg, 'メモ')).toHaveAccessibleDescription(MSG.memoTooLong);
      await dialogField(dlg, 'メモ').fill('あ');
      await expect(dialogField(dlg, 'メモ')).toHaveAccessibleDescription('');
    });

    test('返却日を途中までしか入れていない（日付として読めない）：返却日の誤りの文が出て、送らない。入れ切ると消える', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      const returnedOn = dialogField(dlg, '返却日');
      await returnedOn.fill('');
      await returnedOn.focus();
      await page.keyboard.type('12');
      await expect(returnedOn).toHaveValue('');
      expect(await returnedOn.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);
      await submit(dlg).click();
      await expect(returnedOn).toHaveAccessibleDescription(MSG.returnedOnInvalid);
      expect(mock.returnBodies).toEqual([]);
      await returnedOn.fill(japanDate());
      await expect(returnedOn).toHaveAccessibleDescription('');
    });

    // ---- 送る値・成功 ----
    test('押すと C-08 に returnedOn・memo（前後の空白を取り除く）を送る。成功：ダイアログが閉じ、帯「返却を登録しました（A001）」。C-02 を読み直し、保管中になる', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.detailAfter = inStock({ loans: [{ ...CURRENT_LOAN, returnedOn: japanDate(), memo: '異常なし' }, PAST_LOAN] });
      await dialogField(dlg, 'メモ').fill('  異常なし  ');
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.returnBodies).toEqual([{ returnedOn: japanDate(), memo: '異常なし' }]);
      expect(mock.returnIds).toEqual(['101']);
      await expectInfo(page, 'loan-status', '貸出状態', '保管中');
      await expectInfo(page, 'lent-on', '貸出日', '―');
      await expect(button(page, '貸出を登録')).toBeVisible();
      await expect(button(page, '返却を登録')).toHaveCount(0);
      await expect(page.getByTestId('loan-row').first().getByRole('cell').nth(4)).toHaveText('異常なし');
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('メモが空白だけのときは、memo は null で送る', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      await dialogField(dlg, 'メモ').fill('   ');
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies).toEqual([{ returnedOn: japanDate(), memo: null }]);
    });

    test('返事を待つ間は、実行ボタンもキャンセルも押せず、窓の外を押しても閉じない。1回だけ送る', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      const g = gate();
      mock.returnGate = g.promise;
      await submit(dlg).click();
      await expect(submit(dlg)).toBeDisabled();
      await expect(dlg.getByRole('button', { name: 'キャンセル', exact: true })).toBeDisabled();
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toBeVisible();
      g.release();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies).toHaveLength(1);
    });

    // ---- 失敗（9.2） ----
    test('400（入力の誤り。errors に欄の名前あり）：その欄のすぐ下にサーバーの文を出す。ダイアログは開いたまま、入力は消えない。読み直さない', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = {
        status: 400,
        message: '入力内容に誤りがあります。',
        errors: [
          { field: 'returnedOn', message: MSG.returnedOnBeforeLent('2026/10/01') },
          { field: 'memo', message: MSG.memoTooLong },
        ],
      };
      await dialogField(dlg, 'メモ').fill('メモ');
      await submit(dlg).click();
      await expect(dialogField(dlg, '返却日')).toHaveAccessibleDescription(MSG.returnedOnBeforeLent('2026/10/01'));
      await expect(dialogField(dlg, 'メモ')).toHaveAccessibleDescription(MSG.memoTooLong);
      await expect(dialogField(dlg, 'メモ')).toHaveValue('メモ');
      await expect(dialog(page)).toBeVisible();
      await expectNotReloaded(page, mock);
    });

    test('409（ほかの人が先に返した）：赤の帯に「この備品はすでに返却されています」を出し、ダイアログを閉じて、画面を読み直す（保管中になる）', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 409, message: MSG.alreadyReturned };
      mock.detail = inStock();
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.alreadyReturned);
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(dialog(page)).toHaveCount(0);
      await expectInfo(page, 'loan-status', '貸出状態', '保管中');
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('400（そのほか）：赤の帯にサーバーの文を出し、ダイアログを閉じて、画面を読み直す', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 400, message: 'エラーの文' };
      await submit(dlg).click();
      await expect(bar(page)).toHaveText('エラーの文');
      await expect(dialog(page)).toHaveCount(0);
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('404（備品が消された）：赤の帯「対象が見つかりません。」を出し、ダイアログを閉じて、読み直して S-19 になる', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 404, message: MSG.notFound };
      mock.getReply = { status: 404, message: MSG.notFound };
      await submit(dlg).click();
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
      await expect(bar(page)).toHaveText(MSG.notFound);
      await expect(dialog(page)).toHaveCount(0);
    });

    test('403（権限を外された）：赤の帯を出し、ダイアログを閉じる。読み直さない', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 403, message: MSG.forbidden };
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.forbidden);
      await expect(dialog(page)).toHaveCount(0);
      await expectNotReloaded(page, mock);
    });

    test('503：赤の帯にサーバーの文を出す。ダイアログは開いたまま、もう一度押せる', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 503, message: MSG.busy };
      await dialogField(dlg, 'メモ').fill('メモ');
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.busy);
      await expect(dialog(page)).toBeVisible();
      await expect(dialogField(dlg, 'メモ')).toHaveValue('メモ');
      mock.returnReply = null;
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.returned('A001'));
      expect(mock.returnBodies).toHaveLength(2);
    });

    test('500：赤の帯「問題が発生しました。…」を出す。ダイアログは開いたまま', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 500, message: MSG.system };
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.system);
      await expect(dialog(page)).toBeVisible();
      await expect(submit(dlg)).toBeEnabled();
    });

    test('つながらない：赤の帯「問題が発生しました。…」を出す。ダイアログは開いたまま、もう一度押せる', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.networkDown = true;
      await submit(dlg).click();
      await expect(bar(page)).toHaveText(MSG.system);
      await expect(dialog(page)).toBeVisible();
      await expect(submit(dlg)).toBeEnabled();
    });

    test('401（途中でログインが切れた）：ログイン画面に移る', async ({ page }) => {
      const { mock, dlg } = await openReturn(page);
      mock.returnReply = { status: 401, message: 'ログインしてください。' };
      await submit(dlg).click();
      await expect(page).toHaveURL(/\/login/);
    });
  });

  // ---------------------------------------------------------------------------------
  test.describe('削除（5章 No.10〜13、9.1・9.2）', () => {
    const openDelete = async (page: Page, base: Detail = inStock()) => {
      const mock = await open(page, base);
      await button(page, '削除').click();
      await expect(dialog(page)).toBeVisible();
      return { mock, dlg: dialog(page) };
    };

    test('「削除」を押すと、確認のダイアログが出る：「この備品を削除します。…」。実行ボタンは「削除する」、「キャンセル」もある。API はまだ呼ばない', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      await expect(dlg).toContainText(MSG.deleteConfirm);
      await expect(dlg.getByRole('button', { name: '削除する', exact: true })).toBeVisible();
      await expect(dlg.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible();
      expect(mock.deleteQueries).toEqual([]);
    });

    test('「キャンセル」で、何も起きずに閉じる（削除しない）', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      await dlg.getByRole('button', { name: 'キャンセル', exact: true }).click();
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.deleteQueries).toEqual([]);
      await expect(heading(page)).toHaveText('A001　PC');
    });

    test('窓の外を押すと、閉じる（処理中でないとき）。削除しない', async ({ page }) => {
      const { mock } = await openDelete(page);
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toHaveCount(0);
      expect(mock.deleteQueries).toEqual([]);
    });

    test('「削除する」：警告がなければ、C-05 を警告の確認なしで1回呼ぶ。成功：帯「削除しました（A001）」を出して S-07（/equipment）に移る', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(page).toHaveURL('/equipment');
      await expect(bar(page)).toHaveText(MSG.deleted('A001'));
      await expect(bar(page)).toHaveAttribute('role', 'status');
      await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
      expect(mock.deleteQueries).toEqual(['']);
      expect(mock.deleteIds).toEqual(['101']);
    });

    test('削除したあと、ブラウザの「戻る」で、削除した備品の画面には戻らない（履歴を置き換える）', async ({ page }) => {
      const mock = await open(page);
      await page.goto('/equipment');
      await page.getByTestId('equipment-row').first().click();
      await expect(page).toHaveURL('/equipment/101');
      await button(page, '削除').click();
      await dialog(page).getByRole('button', { name: '削除する', exact: true }).click();
      await expect(page).toHaveURL('/equipment');
      await page.goBack();
      // 「戻る」は、削除した備品の画面（/equipment/101）ではなく、その前の画面（S-07。/equipment）に戻る
      await expect(page).toHaveURL('/equipment');
      await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
      expect(mock.deleteQueries).toEqual(['']);
      expect(mock.deleteIds).toEqual(['101']);
    });

    test('警告（管理状態が不明）：削除はしない。ダイアログを開いたまま、文が警告（サーバーの文そのまま）に入れ替わり、実行ボタンは「それでも削除する」になる', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, inStock({ status: 'MISSING' }));
      mock.deleteWarning = [MSG.warnMissing];
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(dlg).toContainText(MSG.warnMissing);
      await expect(dlg).not.toContainText(MSG.deleteConfirm);
      await expect(dlg.getByRole('button', { name: 'それでも削除する', exact: true })).toBeVisible();
      await expect(dlg.getByRole('button', { name: '削除する', exact: true })).toHaveCount(0);
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.deleteQueries).toEqual(['']);
    });

    test('警告（管理状態が廃棄）：「それでも削除する」で、C-05 を warningConfirmed=true で呼ぶ。成功：帯「削除しました（A001）」を出して S-07 に移る', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, inStock({ status: 'DISPOSED', disposedOn: '2026-11-01' }));
      mock.deleteWarning = [MSG.warnDisposed];
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(dlg).toContainText(MSG.warnDisposed);
      await dlg.getByRole('button', { name: 'それでも削除する', exact: true }).click();
      await expect(page).toHaveURL('/equipment');
      await expect(bar(page)).toHaveText(MSG.deleted('A001'));
      expect(mock.deleteQueries).toEqual(['', '?warningConfirmed=true']);
    });

    test('警告のあとに「キャンセル」で閉じ、もう一度「削除」を押すと、最初の確認（「この備品を削除します。…」「削除する」）から始まる', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, inStock({ status: 'MISSING' }));
      mock.deleteWarning = [MSG.warnMissing];
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(dlg).toContainText(MSG.warnMissing);
      await dlg.getByRole('button', { name: 'キャンセル', exact: true }).click();
      await expect(dialog(page)).toHaveCount(0);
      await button(page, '削除').click();
      await expect(dialog(page)).toContainText(MSG.deleteConfirm);
      await expect(dialog(page).getByRole('button', { name: '削除する', exact: true })).toBeVisible();
      expect(mock.deleteQueries).toEqual(['']);
    });

    test('警告が複数あるときは、すべて出す', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, inStock({ status: 'MISSING' }));
      mock.deleteWarning = ['警告その1です。', '警告その2です。'];
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(dlg).toContainText('警告その1です。');
      await expect(dlg).toContainText('警告その2です。');
    });

    test('返事を待つ間は、実行ボタンも押せず、「キャンセル」も窓の外も閉じない。1回だけ送る', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      const g = gate();
      mock.deleteGate = g.promise;
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(dlg.getByRole('button', { name: '削除する', exact: true })).toBeDisabled();
      await dlg.getByRole('button', { name: 'キャンセル', exact: true }).click();
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toBeVisible();
      expect(mock.deleteQueries).toEqual(['']);
      g.release();
      await expect(page).toHaveURL('/equipment');
      expect(mock.deleteQueries).toEqual(['']);
    });

    test('警告を待っている間に閉じられない：警告が返ったあとに、ダイアログは開き直らない（閉じていない）', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, inStock({ status: 'MISSING' }));
      const g = gate();
      mock.deleteGate = g.promise;
      mock.deleteWarning = [MSG.warnMissing];
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await dlg.getByRole('button', { name: 'キャンセル', exact: true }).click();
      g.release();
      await expect(dialog(page)).toContainText(MSG.warnMissing);
    });

    test('警告を見ている間に貸出中に変わった（C-05 が 400）：削除せず、赤の帯にサーバーの文を出し、ダイアログを閉じて、画面を読み直す', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, inStock({ status: 'MISSING' }));
      mock.deleteWarning = [MSG.warnMissing];
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(dlg).toContainText(MSG.warnMissing);
      mock.deleteConfirmedReply = { status: 400, message: MSG.lentCannotDelete };
      mock.detail = detail({ status: 'MISSING' });
      await dlg.getByRole('button', { name: 'それでも削除する', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.lentCannotDelete);
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(dialog(page)).toHaveCount(0);
      await expect(page).toHaveURL('/equipment/101');
      await expectInfo(page, 'loan-status', '貸出状態', '貸出中（山田太郎）');
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('400（貸出中の備品は削除できません）：赤の帯にサーバーの文を出し、ダイアログを閉じて、画面を読み直す', async ({ page }) => {
      const { mock, dlg } = await openDelete(page, detail());
      mock.deleteReply = { status: 400, message: MSG.lentCannotDelete };
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.lentCannotDelete);
      await expect(dialog(page)).toHaveCount(0);
      await expect.poll(() => mock.getCount - mock.base).toBe(1);
    });

    test('404（備品が消された）：赤の帯「対象が見つかりません。」を出し、ダイアログを閉じて、読み直して S-19 になる', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      mock.deleteReply = { status: 404, message: MSG.notFound };
      mock.getReply = { status: 404, message: MSG.notFound };
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
      await expect(bar(page)).toHaveText(MSG.notFound);
      await expect(dialog(page)).toHaveCount(0);
    });

    test('403（権限を外された）：赤の帯を出し、ダイアログを閉じる。読み直さない', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      mock.deleteReply = { status: 403, message: MSG.forbidden };
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.forbidden);
      await expect(dialog(page)).toHaveCount(0);
      await expectNotReloaded(page, mock);
      await expect(page).toHaveURL('/equipment/101');
    });

    test('500：赤の帯「問題が発生しました。…」を出す。ダイアログは開いたまま、もう一度押せる', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      mock.deleteReply = { status: 500, message: MSG.system };
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.system);
      await expect(dialog(page)).toBeVisible();
      await expect(dlg.getByRole('button', { name: '削除する', exact: true })).toBeEnabled();
    });

    test('503（操作が重なった）：赤の帯にサーバーの文を出す。ダイアログは開いたまま、もう一度押せる', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      mock.deleteReply = { status: 503, message: MSG.busy };
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.busy);
      await expect(dialog(page)).toBeVisible();
      await expect(dlg.getByRole('button', { name: '削除する', exact: true })).toBeEnabled();
      await expectNotReloaded(page, mock);
    });

    test('つながらない：赤の帯「問題が発生しました。…」を出す。ダイアログは開いたまま', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      mock.networkDown = true;
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(bar(page)).toHaveText(MSG.system);
      await expect(dialog(page)).toBeVisible();
    });

    test('401（途中でログインが切れた）：ログイン画面に移る', async ({ page }) => {
      const { mock, dlg } = await openDelete(page);
      mock.deleteReply = { status: 401, message: 'ログインしてください。' };
      await dlg.getByRole('button', { name: '削除する', exact: true }).click();
      await expect(page).toHaveURL(/\/login/);
    });

    test('「削除」を押すとき、前の帯を消す', async ({ page }) => {
      const mock = await open(page);
      mock.confirmReply = { status: 500, message: MSG.system };
      await button(page, '確認した').click();
      await expect(bar(page)).toHaveText(MSG.system);
      await button(page, '削除').click();
      await expect(bar(page)).toHaveCount(0);
    });
  });
});

// =====================================================================================
// 画面の大きさ：スマートフォンと PC の両方で確かめる（詳細設計 2.3、10章 No.2・No.20）
// =====================================================================================
test.describe('S-08 備品詳細：画面の大きさ（スマートフォンと PC）', () => {
  test('貸出履歴：PC は表、スマートフォンは1件ずつのカード（貸出日・借用者・返却予定日・返却日・メモ）', async ({ page }) => {
    await open(page);
    if (isMobile()) {
      const cards = page.getByTestId('loan-card');
      await expect(cards).toHaveCount(2);
      await expect(page.getByTestId('loan-table')).toHaveCount(0);
      await expect(cards.nth(0)).toContainText('貸出日 2026/10/01');
      await expect(cards.nth(0)).toContainText('借用者 山田太郎');
      await expect(cards.nth(0)).toContainText('返却予定日 ―');
      await expect(cards.nth(0)).toContainText('返却日 ―');
      await expect(cards.nth(0)).toContainText('メモ ―');
      await expect(cards.nth(1)).toContainText('貸出日 2026/04/01');
      await expect(cards.nth(1)).toContainText('借用者 佐藤次郎');
      await expect(cards.nth(1)).toContainText('返却予定日 2026/09/30');
      await expect(cards.nth(1)).toContainText('返却日 2026/09/28');
      await expect(cards.nth(1)).toContainText('メモ 画面に小さな傷');
    } else {
      await expect(page.getByTestId('loan-table')).toBeVisible();
      await expect(page.getByTestId('loan-row')).toHaveCount(2);
      await expect(page.getByTestId('loan-card')).toHaveCount(0);
    }
  });

  test('一般社員（本物のログイン）：スマートフォンでも PC でも、操作のボタンは出ない。貸出履歴は、スマートフォンはカード、PC は表', async ({ page }) => {
    await loginAs(page, 'ippan');
    await mockApis(page);
    await page.goto('/equipment/101');
    await expect(heading(page)).toHaveText('A001　PC');
    for (const name of ['編集', '削除', '確認した', '貸出を登録', '返却を登録', 'すべての履歴を見る']) {
      await expect(button(page, name)).toHaveCount(0);
    }
    if (isMobile()) {
      await expect(page.getByTestId('loan-card')).toHaveCount(2);
      await expect(page.getByTestId('loan-card').nth(1)).toContainText('メモ 画面に小さな傷');
    } else {
      await expect(page.getByTestId('loan-row')).toHaveCount(2);
    }
    await noOverflow(page);
  });

  test('貸出履歴が0件のとき：スマートフォンでも PC でも、見出しだけ（カードも表も出ない）', async ({ page }) => {
    await open(page, inStock({ loans: [] }));
    await expect(page.getByRole('heading', { name: '貸出履歴（新しい順）' })).toBeVisible();
    await expect(page.getByTestId('loan-card')).toHaveCount(0);
    await expect(page.getByTestId('loan-table')).toHaveCount(0);
  });

  test('スマートフォンでは、名前と値を1項目ずつ縦に並べる。PC では、横に並べる', async ({ page }) => {
    await open(page);
    const maker = await info(page, 'maker').boundingBox();
    const model = await info(page, 'model').boundingBox();
    expect(maker).not.toBeNull();
    expect(model).not.toBeNull();
    if (isMobile()) {
      expect(model!.y).toBeGreaterThan(maker!.y + maker!.height - 1);
      expect(Math.abs(model!.x - maker!.x)).toBeLessThan(2);
    } else {
      expect(Math.abs(model!.y - maker!.y)).toBeLessThan(2);
      expect(model!.x).toBeGreaterThan(maker!.x + maker!.width - 1);
    }
  });

  test('編集・削除のボタンは、スマートフォンでは見出しの下、PC では見出しの右に並ぶ', async ({ page }) => {
    await open(page);
    const title = await heading(page).boundingBox();
    const edit = await button(page, '編集').boundingBox();
    expect(title).not.toBeNull();
    expect(edit).not.toBeNull();
    if (isMobile()) {
      expect(edit!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
    } else {
      expect(edit!.x).toBeGreaterThan(title!.x + title!.width);
    }
  });

  test('横にスクロールしなくても使える（長い管理番号・モデル名・備考・メモでも）', async ({ page }) => {
    await open(
      page,
      detail({
        managementNo: 'A'.repeat(40),
        model: 'ThinkPad-X1-Carbon-Gen-11-Extra-Long-Model-Name-0123456789-0123456789-0123456789',
        note: 'とても長い備考'.repeat(30),
        loans: [{ ...CURRENT_LOAN, borrowerName: '長い名前'.repeat(15), memo: 'とても長いメモ'.repeat(30) }, PAST_LOAN],
      }),
    );
    await noOverflow(page);
  });

  test('ボタンの高さは 44px 以上（< 備品一覧に戻る・編集・削除・確認した・返却を登録・すべての履歴を見る）', async ({ page }) => {
    await open(page);
    for (const name of ['< 備品一覧に戻る', '編集', '削除', '確認した', '返却を登録', 'すべての履歴を見る']) {
      const box = await button(page, name).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
  });

  test('貸出を登録を押すと、ダイアログが画面の幅に収まって開く（横にスクロールしない）。ボタンの高さは 44px 以上', async ({ page }) => {
    await open(page, inStock({ managementNo: 'A'.repeat(60) }));
    await button(page, '貸出を登録').click();
    const dlg = dialog(page);
    await expect(dlg).toBeVisible();
    const viewport = page.viewportSize();
    const box = await dlg.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
    await noContentOverflow(dlg);
    for (const name of ['キャンセル', '貸出を登録']) {
      const b = await dlg.getByRole('button', { name, exact: true }).boundingBox();
      expect(b?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
    await noOverflow(page);
  });

  test('返却を登録を押すと、ダイアログが画面の幅に収まって開く。ボタンの高さは 44px 以上', async ({ page }) => {
    await open(page, detail({ managementNo: 'A'.repeat(60) }));
    await button(page, '返却を登録').click();
    const dlg = dialog(page);
    await expect(dlg).toBeVisible();
    const viewport = page.viewportSize();
    const box = await dlg.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
    await noContentOverflow(dlg);
    for (const name of ['キャンセル', '返却を登録']) {
      const b = await dlg.getByRole('button', { name, exact: true }).boundingBox();
      expect(b?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
  });

  test('借用者の候補：スマートフォンでも、打つと候補が出て、選べる', async ({ page }) => {
    const mock = await open(page, inStock());
    await button(page, '貸出を登録').click();
    const dlg = dialog(page);
    await pickBorrower(page, dlg, USERS[0]);
    mock.detailAfter = detail();
    await dlg.getByRole('button', { name: '貸出を登録', exact: true }).click();
    await expect(bar(page)).toHaveText(MSG.lent('A001'));
    expect(mock.loanBodies).toEqual([{ userId: 5, lentOn: japanDate(), dueOn: null }]);
  });

  test('削除の確認のダイアログが、画面の幅に収まって開く', async ({ page }) => {
    await open(page);
    await button(page, '削除').click();
    const dlg = dialog(page);
    await expect(dlg).toContainText(MSG.deleteConfirm);
    const viewport = page.viewportSize();
    const box = await dlg.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
    await noContentOverflow(dlg);
  });
});
