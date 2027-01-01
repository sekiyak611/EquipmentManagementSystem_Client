// S-06 備品を借りる画面のテスト（画面設計 4章、詳細設計 equipment/mine/S-06_備品を借りる.md、テスト方針 5章）。
// S-06 はスマートフォン優先の画面（画面一覧 7章）なので、スマートフォンと PC の両方の大きさで動かす。
// 借りられる備品を探す API（B-05）と借りる API（B-02）は、Server の実装がまだない（ZPOP-178・ZPOP-166）。そのため、
// 種別の一覧（K-01）・B-05・B-02 の返事は、page.route で差し替える（S-05 のテストと同じ。2026-11-25 に人が決めた）。
// 画面からの送り方（送る値）は、差し替えた API が受け取った値で確かめる。
// メニューは、本物の Server と本物のログインで確かめる。Server との本物のつながりは、Server の実装ができてから、API のテストとシナリオテストで確かめる。
import { expect, test, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

type Available = {
  equipmentId: number;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  size: string | null;
  resolution: string | null;
  heightAdjustable: boolean | null;
  pivot: boolean | null;
};
type Reply = { status: number; message: string; errors?: { field: string | null; message: string }[] };
type Query = { keyword: string | null; categoryId: string | null; page: string | null };

const SYSTEM_ERROR = '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。';
const CATEGORIES = [
  { id: 1, name: 'PC' },
  { id: 2, name: 'モニター' },
  { id: 3, name: 'マウス' },
];
const PAGE_SIZE = 20;
/** 返却予定日が今日以降でないときの文（画面設計 4章）。サーバーの 400 の文も同じ */
const DUE_ON_MESSAGE = '返却予定日は今日以降の日付を入力してください';

/** 備品1件（n 番目）。種別は PC、メーカーとモデルだけで、仕様はなし */
function equip(n: number, overrides: Partial<Available> = {}): Available {
  return {
    equipmentId: 200 + n,
    managementNo: `A${String(n).padStart(3, '0')}`,
    categoryName: 'PC',
    maker: 'Lenovo',
    model: `ThinkPad X${n}`,
    size: null,
    resolution: null,
    heightAdjustable: null,
    pivot: null,
    ...overrides,
  };
}

const ok = (data: unknown) => ({ status: 200, message: '', data, errors: null });
const fail = (reply: Reply) => ({ status: reply.status, message: reply.message, data: null, errors: reply.errors ?? null });

/** テストが返事を出す時を決めるための、手で開ける門 */
function gate(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** 差し替えた API の状態。テストが、備品・返事・遅れ・エラーを入れ替える */
type Mock = {
  /** 借りられる備品のすべて（B-05 は、ここから条件で絞って、20件ずつ返す） */
  all: Available[];
  /** B-05 が受け取った条件（呼ばれた順） */
  queries: Query[];
  /** 画面を開いた直後の B-05 の呼ばれた回数（開発用の画面は、最初に2回呼ぶことがある。そのあとの増えた分で確かめる） */
  initialQueries: number;
  /** K-01 が呼ばれた回数 */
  categoryGets: number;
  /** B-02 が受け取った本文 */
  loanBodies: { equipmentId: number; dueOn: string | null }[];
  /** S-05 の一覧（B-01）が呼ばれた回数 */
  myLoanGets: number;
  categoriesReply: Reply | null;
  listReply: Reply | null;
  /** 入れると、その条件の B-05 の返事を、返された Promise が終わるまで出さない */
  listGate: ((query: Query) => Promise<void> | null) | null;
  loanReply: Reply | null;
  loanGate: Promise<void> | null;
  /** true なら、借りる送信がつながらない */
  networkDown: boolean;
  /** true なら、B-05（一覧を読む）がつながらない */
  listNetworkDown: boolean;
};

function respond(route: Route, reply: Reply | null, data: unknown, successStatus = 200) {
  return route.fulfill({
    status: reply ? reply.status : successStatus,
    contentType: 'application/json',
    body: JSON.stringify(reply ? fail(reply) : ok(data)),
  });
}

async function mockBorrow(page: Page, all: Available[]): Promise<Mock> {
  const mock: Mock = {
    all,
    queries: [],
    initialQueries: 0,
    categoryGets: 0,
    loanBodies: [],
    myLoanGets: 0,
    categoriesReply: null,
    listReply: null,
    listGate: null,
    loanReply: null,
    loanGate: null,
    networkDown: false,
    listNetworkDown: false,
  };
  let borrowed: Available | null = null;

  await page.route('**/api/categories', async (route) => {
    mock.categoryGets += 1;
    await respond(route, mock.categoriesReply, CATEGORIES.map((c) => ({ ...c, equipmentCount: 0, version: 1 })));
  });
  await page.route(/\/api\/me\/available-equipment/, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const query: Query = { keyword: params.get('keyword'), categoryId: params.get('categoryId'), page: params.get('page') };
    mock.queries.push(query);
    if (mock.listNetworkDown) {
      await route.abort('failed');
      return;
    }
    await mock.listGate?.(query);
    const keyword = (query.keyword ?? '').toLowerCase();
    const categoryName = CATEGORIES.find((c) => String(c.id) === query.categoryId)?.name;
    const matched = mock.all.filter(
      (e) =>
        (keyword === '' || [e.managementNo, e.maker ?? '', e.model ?? ''].some((v) => v.toLowerCase().includes(keyword))) &&
        (categoryName === undefined || e.categoryName === categoryName),
    );
    const page1 = Number(query.page ?? '1');
    await respond(route, mock.listReply, {
      items: matched.slice((page1 - 1) * PAGE_SIZE, page1 * PAGE_SIZE),
      page: page1,
      size: PAGE_SIZE,
      totalCount: matched.length,
      totalPages: Math.ceil(matched.length / PAGE_SIZE),
    });
  });
  await page.route('**/api/me/loans', async (route) => {
    if (route.request().method() === 'GET') {
      // 借りたあとに移る S-05 の一覧（B-01）。借りた備品が1件ある
      mock.myLoanGets += 1;
      const items = borrowed
        ? [
            {
              loanId: 900,
              equipmentId: borrowed.equipmentId,
              managementNo: borrowed.managementNo,
              categoryName: borrowed.categoryName,
              maker: borrowed.maker,
              model: borrowed.model,
              lentOn: '2026-11-25',
              dueOn: null,
              overdue: false,
              lastConfirmedOn: '2026-11-25',
              confirmedThisMonth: true,
            },
          ]
        : [];
      await respond(route, null, { unconfirmedCount: 0, reminderAt: '2026-11-25T09:00:00+09:00', reminderPassed: false, items });
      return;
    }
    const body = route.request().postDataJSON() as { equipmentId: number; dueOn: string | null };
    mock.loanBodies.push(body);
    if (mock.networkDown) {
      await route.abort('failed');
      return;
    }
    await mock.loanGate;
    const target = mock.all.find((e) => e.equipmentId === body.equipmentId) ?? null;
    if (!mock.loanReply && target) {
      borrowed = target;
      mock.all = mock.all.filter((e) => e.equipmentId !== body.equipmentId);
    }
    await respond(
      route,
      mock.loanReply,
      target && {
        loanId: 900,
        equipmentId: target.equipmentId,
        managementNo: target.managementNo,
        categoryName: target.categoryName,
        maker: target.maker,
        model: target.model,
        lentOn: '2026-11-25',
        dueOn: body.dueOn,
        overdue: false,
        lastConfirmedOn: '2026-11-25',
        confirmedThisMonth: true,
      },
      201,
    );
  });
  return mock;
}

/** ログインしてから、差し替えた API で S-06 を開く */
async function openBorrow(page: Page, all: Available[]): Promise<Mock> {
  await loginAs(page, 'ippan');
  const mock = await mockBorrow(page, all);
  await page.goto('/borrow');
  await expect(page.getByRole('heading', { name: '備品を借りる' })).toBeVisible();
  await expect(page.getByTestId('borrow-loading')).toHaveCount(0);
  await expect(cards(page).or(page.getByTestId('borrow-empty'))).not.toHaveCount(0);
  mock.initialQueries = mock.queries.length;
  return mock;
}

const cards = (page: Page) => page.getByTestId('borrow-card');
function card(page: Page, managementNo: string) {
  return cards(page).filter({ hasText: managementNo });
}
const bar = (page: Page) => page.getByTestId('message-bar');
const keywordBox = (page: Page) => page.getByRole('textbox', { name: '管理番号・メーカー・モデルで探す' });
const categorySelect = (page: Page) => page.getByRole('combobox', { name: '種別' });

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

/** 日本時間の今日から n 日あとを「2026-11-25」の形で（日本は夏時間がないので、24時間ずつ足してよい） */
function japanDate(plusDays = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + plusDays * 24 * 60 * 60 * 1000));
}

/**
 * 全角の空白と半角の空白を見分けて、文字そのままで比べるための正規表現。
 * toContainText・toHaveText に文字列を渡すと、空白が半角1個にそろえられて比べられる（全角の空白も半角と同じになる）ため、
 * 設計が決めている空白の種類（全角か半角か）を確かめるときは、正規表現にする。whole を付けると、全体が一致する場合だけ通る。
 */
function literal(text: string, whole = false): RegExp {
  const body = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(whole ? `^${body}$` : body);
}

/** 「読まない」ことを確かめる前に、ページからの通信を1往復させる。直前の通信が、テスト側の記録（mock.queries）に載り終わってから確かめるため */
async function roundTrip(page: Page) {
  await page.evaluate(() => fetch('/api/health').then((r) => r.text()).catch(() => ''));
}

/** 時間を止めるテストのとき、React の処理（描き直し・useEffect）が済むまで待つ。止めていると、時計に頼った待ちができないため */
async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(0);
      }),
  );
}

/** 画面を開いたあとで、時間を止める。タイマー（0.4秒の待ちなど）は、page.clock.runFor で進めたときだけ動く */
async function freezeClock(page: Page) {
  await page.clock.pauseAt(Date.now() + 60_000);
}

/** n 件の備品（管理番号は A001 から順に） */
const many = (count: number) => Array.from({ length: count }, (_, i) => equip(i + 1));

async function chooseCategory(page: Page, name: string) {
  await categorySelect(page).click();
  await page.getByRole('option', { name, exact: true }).click();
}

async function openDialog(page: Page, managementNo: string) {
  await card(page, managementNo).getByRole('button', { name: '借りる' }).click();
  const dialog = page.getByRole('dialog', { name: '借りる' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('S-06 備品を借りる：表示', () => {
  test('開くと、見出し・「< 自分の備品に戻る」・探す条件（キーワード・種別「すべて」）・件数・備品が出る。K-01 と B-05 を、条件なしの1ページ目で読む（開発用の画面は、最初に2回読むことがある）', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2), equip(3)]);
    await expect(page.getByRole('button', { name: '< 自分の備品に戻る' })).toBeVisible();
    await expect(keywordBox(page)).toHaveAttribute('placeholder', '管理番号・メーカー・モデルで探す');
    await expect(keywordBox(page)).toHaveValue('');
    await expect(categorySelect(page)).toHaveText('すべて');
    await expect(page.getByTestId('borrow-count')).toHaveText('3件');
    await expect(cards(page)).toHaveCount(3);
    // 開発用の画面は、最初に2回呼ぶことがある。2回呼んでも、同じ条件（条件なし・1ページ目）だけ
    expect(mock.categoryGets).toBeGreaterThanOrEqual(1);
    expect(mock.categoryGets).toBeLessThanOrEqual(2);
    expect(mock.initialQueries).toBeGreaterThanOrEqual(1);
    expect(mock.initialQueries).toBeLessThanOrEqual(2);
    expect(new Set(mock.queries.map((q) => JSON.stringify(q)))).toEqual(
      new Set([JSON.stringify({ keyword: null, categoryId: null, page: '1' })]),
    );
  });

  test('種別の選択肢：「すべて」と、K-01 が返した種別の名前（返された順）', async ({ page }) => {
    await openBorrow(page, [equip(1)]);
    await categorySelect(page).click();
    await expect(page.getByRole('option')).toHaveText(['すべて', 'PC', 'モニター', 'マウス']);
  });

  test('備品1件：管理番号・種別（間は全角の空白）、メーカー・モデル（間は半角の空白）、仕様（値があるものだけ「 / 」でつなぐ）、「借りる」。並びは API が返した順のまま（管理番号の順に並べ直さない）', async ({ page }) => {
    // API が返す順は、A015 → A003（管理番号の順ではない）。画面が並べ直すと、順が変わる
    await openBorrow(page, [
      equip(15, {
        categoryName: 'モニター',
        maker: 'EIZO',
        model: 'FlexScan EV2485',
        size: '24.1インチ',
        resolution: '1920×1200',
        heightAdjustable: true,
        pivot: true,
      }),
      equip(3),
    ]);
    const second = card(page, 'A003');
    await expect(second).toContainText(literal('A003　PC'));
    await expect(second).toContainText(literal('Lenovo ThinkPad X3'));
    // 仕様がなければ、メーカー・モデルの行のあとに何も続かない（段落は、メーカー・モデルの1つだけ。管理番号の行は見出し）
    await expect(second.locator('p')).toHaveCount(1);
    await expect(second.locator('p')).toHaveText(literal('Lenovo ThinkPad X3', true));
    await expect(second.getByRole('button', { name: '借りる' })).toBeVisible();

    const first = card(page, 'A015');
    await expect(first).toContainText(literal('A015　モニター'));
    await expect(first).toContainText(literal('EIZO FlexScan EV2485　24.1インチ / 1920×1200 / 昇降あり / ピボットあり'));
    await expect(cards(page).nth(0)).toContainText('A015');
    await expect(cards(page).nth(1)).toContainText('A003');
  });

  test('仕様：false は「昇降なし」「ピボットなし」、未設定（null）は出さない。空白だけのサイズも出さない', async ({ page }) => {
    await openBorrow(page, [
      equip(1, { heightAdjustable: false, pivot: false }),
      equip(2, { size: '27インチ', heightAdjustable: null, pivot: true }),
      equip(3, { size: '   ', resolution: '2560×1440' }),
    ]);
    await expect(card(page, 'A001')).toContainText(literal('Lenovo ThinkPad X1　昇降なし / ピボットなし'));
    await expect(card(page, 'A002')).toContainText(literal('Lenovo ThinkPad X2　27インチ / ピボットあり'));
    await expect(card(page, 'A002')).not.toContainText('昇降');
    await expect(card(page, 'A003')).toContainText(literal('Lenovo ThinkPad X3　2560×1440'));
  });

  test('メーカーとモデルがなければ、その行を出さない。片方だけなら、その方だけを出す', async ({ page }) => {
    await openBorrow(page, [equip(1, { maker: null, model: null }), equip(2, { maker: null }), equip(3, { model: null })]);
    await expect(card(page, 'A001')).not.toContainText('ThinkPad');
    // メーカー・モデルも仕様もないので、段落がない（管理番号の行は見出し）
    await expect(card(page, 'A001').locator('p')).toHaveCount(0);
    await expect(card(page, 'A002').getByText('ThinkPad X2', { exact: true })).toBeVisible();
    await expect(card(page, 'A003').getByText('Lenovo', { exact: true })).toBeVisible();
  });

  test('借りられる備品が1件もなければ、「借りられる備品がありません。」だけを出す（「0件」は出さない）。探す条件の入力欄は出したまま', async ({ page }) => {
    await openBorrow(page, []);
    await expect(page.getByTestId('borrow-empty')).toHaveText('借りられる備品がありません。');
    await expect(page.getByTestId('borrow-count')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);
    await expect(keywordBox(page)).toBeVisible();
  });

  test('探す条件があって0件なら、「条件に合う備品がありません。」を出す（「0件」は出さない）', async ({ page }) => {
    await openBorrow(page, [equip(1)]);
    await keywordBox(page).fill('見つからない言葉');
    await expect(page.getByTestId('borrow-empty')).toHaveText('条件に合う備品がありません。');
    await expect(page.getByTestId('borrow-count')).toHaveCount(0);
    await expect(keywordBox(page)).toBeVisible();
  });

  test('種別だけを選んで0件でも、「条件に合う備品がありません。」を出す。「すべて」に戻すと、一覧が出る', async ({ page }) => {
    await openBorrow(page, [equip(1)]);
    await chooseCategory(page, 'マウス');
    await expect(page.getByTestId('borrow-empty')).toHaveText('条件に合う備品がありません。');
    await expect(page.getByTestId('borrow-count')).toHaveCount(0);
    await chooseCategory(page, 'すべて');
    await expect(cards(page)).toHaveCount(1);
  });

  test('長い管理番号（30文字）・モデル名・仕様でも、画面とダイアログが横にあふれない', async ({ page }) => {
    // 30文字（上限）でも、幅の広い文字なら、折り返しがないとダイアログからはみ出す（A では収まってしまう）
    const longNo = 'W'.repeat(30);
    await openBorrow(page, [
      equip(1, {
        managementNo: longNo,
        model: 'とても長いモデルの名前'.repeat(8),
        size: '長いサイズの文字'.repeat(6),
        resolution: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(3),
      }),
    ]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const dialog = await openDialog(page, longNo);
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(pageOverflow).toBeLessThanOrEqual(0);
    const dialogOverflow = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(dialogOverflow).toBeLessThanOrEqual(0);
    // 本文（DialogContent）は自分で横スクロールするので、ダイアログの外枠だけでは、はみ出しが分からない
    const contentOverflow = await dialog.locator('.MuiDialogContent-root')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(contentOverflow).toBeLessThanOrEqual(0);
  });

  test('スマートフォンでは「借りる」「さらに表示」が横いっぱいで、PC では並べ方が違う。ボタンの高さは44px以上（「戻る」「さらに表示」「キャンセル」「ダイアログの借りる」も）', async ({ page }, testInfo) => {
    await openBorrow(page, many(25));
    const viewport = page.viewportSize();
    const borrow = await card(page, 'A001').getByRole('button', { name: '借りる' }).boundingBox();
    const back = await page.getByRole('button', { name: '< 自分の備品に戻る' }).boundingBox();
    const more = await page.getByRole('button', { name: 'さらに表示' }).boundingBox();
    expect(borrow && back && more && viewport).toBeTruthy();
    expect(borrow!.height).toBeGreaterThanOrEqual(44);
    expect(back!.height).toBeGreaterThanOrEqual(44);
    expect(more!.height).toBeGreaterThanOrEqual(44);
    if (testInfo.project.name === 'smartphone') {
      expect(borrow!.width).toBeGreaterThan(viewport!.width * 0.8);
      expect(more!.width).toBeGreaterThan(viewport!.width * 0.8);
    } else {
      expect(borrow!.width).toBeLessThan(400);
    }
    const dialog = await openDialog(page, 'A001');
    const cancel = await dialog.getByRole('button', { name: 'キャンセル' }).boundingBox();
    const submit = await dialog.getByRole('button', { name: '借りる', exact: true }).boundingBox();
    expect(cancel && submit).toBeTruthy();
    expect(cancel!.height).toBeGreaterThanOrEqual(44);
    expect(submit!.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('S-06 備品を借りる：探す', () => {
  test('キーワード：入力が止まって0.4秒たってから、前後の空白を取り除いた文字で1回だけ読む。打っている間や、0.4秒たつ前は読まない', async ({ page }) => {
    // 時間を止めて、進めた分だけタイマーが動くようにする（実際の時間に頼らない）
    await page.clock.install();
    const mock = await openBorrow(page, [equip(1), equip(2), equip(10)]);
    await freezeClock(page);
    const reads = () => mock.queries.slice(mock.initialQueries);
    const box = keywordBox(page);
    await box.pressSequentially('  A');
    await settle(page);
    await page.clock.runFor(300);
    await box.pressSequentially('0'); // 前の入力から300ms。0.4秒の待ちは、ここからやり直しになる
    await settle(page);
    await page.clock.runFor(300);
    await box.pressSequentially('1 ');
    await settle(page);
    await page.clock.runFor(399); // 最後の入力から399ms：まだ読まない
    await settle(page);
    await roundTrip(page);
    expect(reads()).toEqual([]);
    await page.clock.runFor(1); // 400ms：読む
    await expect(cards(page)).toHaveCount(1);
    await expect(card(page, 'A010')).toBeVisible();
    // 止まったあとの1回だけ（打っている間の「A」「A0」では読まない）。前後の空白は取り除く
    expect(reads()).toEqual([{ keyword: 'A01', categoryId: null, page: '1' }]);
    await expect(page.getByTestId('borrow-count')).toHaveText('1件');
  });

  test('キーワード：日本語の変換中は条件にしない。変換が終わってから0.4秒たったら読む', async ({ page }) => {
    await page.clock.install();
    const mock = await openBorrow(page, [equip(1), equip(2, { model: 'ノート' })]);
    await freezeClock(page);
    const box = keywordBox(page);
    await box.dispatchEvent('compositionstart');
    await box.fill('ノー');
    await settle(page);
    // 変換中は、時間をだいぶ進めても読まない
    await page.clock.runFor(5000);
    await settle(page);
    await roundTrip(page);
    expect(mock.queries).toHaveLength(mock.initialQueries);
    await box.dispatchEvent('compositionend');
    await settle(page);
    await page.clock.runFor(399);
    await settle(page);
    await roundTrip(page);
    expect(mock.queries).toHaveLength(mock.initialQueries);
    await page.clock.runFor(1);
    await expect(cards(page)).toHaveCount(1);
    expect(mock.queries.at(-1)).toEqual({ keyword: 'ノー', categoryId: null, page: '1' });
  });

  test('キーワード：空白だけを入れても、条件は変わらないので読み直さない', async ({ page }) => {
    await page.clock.install();
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    await freezeClock(page);
    await keywordBox(page).fill('   ');
    await settle(page);
    await page.clock.runFor(1000);
    await settle(page);
    expect(mock.queries).toHaveLength(mock.initialQueries);
    await expect(cards(page)).toHaveCount(2);
  });

  test('キーワード：「&」「#」「+」を含む文字も、そのまま B-05 に送る', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    await keywordBox(page).fill('A&B#C+D');
    await expect.poll(() => mock.queries.at(-1)?.keyword).toBe('A&B#C+D');
    expect(mock.queries.at(-1)).toEqual({ keyword: 'A&B#C+D', categoryId: null, page: '1' });
  });

  test('探す条件は URL に入れない：条件を入れても URL は /borrow のまま。開き直すと、条件は空に戻る', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2, { categoryName: 'モニター' })]);
    await chooseCategory(page, 'モニター');
    await keywordBox(page).fill('A002');
    await expect.poll(() => mock.queries.at(-1)?.keyword).toBe('A002');
    await expect(cards(page)).toHaveCount(1);
    expect(new URL(page.url()).search).toBe('');
    expect(new URL(page.url()).pathname).toBe('/borrow');
    await page.reload();
    await expect(cards(page)).toHaveCount(2);
    await expect(keywordBox(page)).toHaveValue('');
    await expect(categorySelect(page)).toHaveText('すべて');
  });

  test('キーワード：消して空にすると、キーワードなしで読み直す', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    await keywordBox(page).fill('A001');
    await expect(cards(page)).toHaveCount(1);
    await keywordBox(page).fill('');
    await expect(cards(page)).toHaveCount(2);
    expect(mock.queries.at(-1)).toEqual({ keyword: null, categoryId: null, page: '1' });
  });

  test('種別を選ぶと、0.4秒を待たずに、その種別で1ページ目から読み直す。「すべて」に戻すと条件なしに戻る', async ({ page }) => {
    // 時間を止める：タイマーが動かないので、すぐ読まれたなら、0.4秒を待たずに読んだことになる
    await page.clock.install();
    const mock = await openBorrow(page, [equip(1), equip(2, { categoryName: 'モニター' }), equip(3, { categoryName: 'モニター' })]);
    await freezeClock(page);
    await chooseCategory(page, 'モニター');
    await expect(cards(page)).toHaveCount(2);
    await expect(page.getByTestId('borrow-count')).toHaveText('2件');
    expect(mock.queries.at(-1)).toEqual({ keyword: null, categoryId: '2', page: '1' });
    await page.clock.runFor(1000); // メニューが閉じる動きを進める
    await chooseCategory(page, 'すべて');
    await expect(cards(page)).toHaveCount(3);
    expect(mock.queries.at(-1)).toEqual({ keyword: null, categoryId: null, page: '1' });
  });

  test('種別を選んだとき、書きかけのキーワードも、0.4秒を待たずに同じ読み込みで条件にする', async ({ page }) => {
    await page.clock.install();
    const mock = await openBorrow(page, [equip(1), equip(2, { categoryName: 'モニター' }), equip(3, { categoryName: 'モニター', maker: 'EIZO' })]);
    await freezeClock(page);
    await keywordBox(page).fill('EIZO');
    await settle(page);
    await chooseCategory(page, 'モニター');
    await expect(cards(page)).toHaveCount(1);
    await expect(card(page, 'A003')).toBeVisible();
    // 時間を進めていないのに、キーワードと種別がいっしょに送られた。その1回だけ
    expect(mock.queries.filter((q) => q.categoryId === '2')).toEqual([{ keyword: 'EIZO', categoryId: '2', page: '1' }]);
    // あとから0.4秒のタイマーが動いても、条件は同じなので読み直さない
    const count = mock.queries.length;
    await page.clock.runFor(1000);
    await settle(page);
    expect(mock.queries).toHaveLength(count);
  });

  test('探している間（条件を変えたあと）は、一覧と件数を隠して、読み込み中の印を出す。古い一覧は見えない', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2, { categoryName: 'モニター' })]);
    const g = gate();
    mock.listGate = (q) => (q.categoryId === '2' ? g.promise : null);
    await chooseCategory(page, 'モニター');
    await expect(page.getByTestId('borrow-loading')).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByTestId('borrow-count')).toHaveCount(0);
    // 探す条件の入力欄は、出したまま
    await expect(keywordBox(page)).toBeVisible();
    await expect(categorySelect(page)).toHaveText('モニター');
    g.release();
    await expect(cards(page)).toHaveCount(1);
    await expect(card(page, 'A002')).toBeVisible();
  });
});

test.describe('S-06 備品を借りる：さらに表示', () => {
  test('20件を超えると「さらに表示」が出る。押すたびに、次のページ（読んだ最後のページ＋1）を一覧の続きに足し、件数は変わらず、最後のページなら「さらに表示」が消える', async ({ page }) => {
    const mock = await openBorrow(page, many(45));
    await expect(page.getByTestId('borrow-count')).toHaveText('45件');
    await expect(cards(page)).toHaveCount(20);
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect(cards(page)).toHaveCount(40);
    await expect(page.getByRole('button', { name: 'さらに表示' })).toBeEnabled();
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect(cards(page)).toHaveCount(45);
    await expect(page.getByTestId('borrow-count')).toHaveText('45件');
    await expect(page.getByRole('button', { name: 'さらに表示' })).toHaveCount(0);
    expect(mock.queries.slice(mock.initialQueries).map((q) => q.page)).toEqual(['2', '3']);
    // 並びは、先に出ていた分のあとに続く
    await expect(cards(page).nth(19)).toContainText('A020');
    await expect(cards(page).nth(20)).toContainText('A021');
    await expect(cards(page).nth(44)).toContainText('A045');
  });

  test('20件ちょうどなら、「さらに表示」は出ない', async ({ page }) => {
    await openBorrow(page, many(20));
    await expect(cards(page)).toHaveCount(20);
    await expect(page.getByRole('button', { name: 'さらに表示' })).toHaveCount(0);
  });

  test('二重押し：読んでいる間は「さらに表示」が押せず、押し直しても読まない。一覧は隠さない', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    const g = gate();
    mock.listGate = (q) => (q.page === '2' ? g.promise : null);
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect(page.getByRole('button', { name: 'さらに表示' })).toBeDisabled();
    await expect(cards(page)).toHaveCount(20);
    await page.getByRole('button', { name: 'さらに表示' }).click({ force: true });
    g.release();
    await expect(cards(page)).toHaveCount(25);
    expect(mock.queries.filter((q) => q.page === '2')).toHaveLength(1);
  });

  test('「さらに表示」の返事を待つ間に条件を変えたら、古い条件の備品は足さない', async ({ page }) => {
    const mock = await openBorrow(page, [...many(25), equip(90, { categoryName: 'モニター' })]);
    const g = gate();
    mock.listGate = (q) => (q.page === '2' ? g.promise : null);
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await chooseCategory(page, 'モニター');
    await expect(cards(page)).toHaveCount(1);
    // 古い2ページ目の返事が、実際に画面に届くまで待ってから確かめる（届く前に確かめると、足すバグがあっても通ってしまう）
    const stale = page.waitForResponse(
      (r) => r.url().includes('/api/me/available-equipment') && new URL(r.url()).searchParams.get('page') === '2',
    );
    g.release();
    await (await stale).finished();
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await settle(page);
    // 古い2ページ目（A021〜A025）が、足されていない
    await expect(card(page, 'A090')).toBeVisible();
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByTestId('borrow-count')).toHaveText('1件');
    await expect(page.getByRole('button', { name: 'さらに表示' })).toHaveCount(0);
  });

  test('「さらに表示」の返事を待つ間に、条件を変えて元に戻しても、古い返事の備品は足さない', async ({ page }) => {
    const mock = await openBorrow(page, [...many(25), equip(90, { categoryName: 'モニター' })]);
    const g = gate();
    let held = false;
    // 最初の2ページ目の返事だけを止める（元に戻したあとの読み込みは止めない）
    mock.listGate = (q) => {
      if (q.page === '2' && !held) {
        held = true;
        return g.promise;
      }
      return null;
    };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect.poll(() => held).toBe(true);
    await chooseCategory(page, 'モニター');
    await expect(cards(page)).toHaveCount(1);
    await chooseCategory(page, 'すべて');
    // 条件は、最初と同じ「すべて」に戻った。1ページ目（20件）を読み直して出している
    await expect(cards(page)).toHaveCount(20);
    const stale = page.waitForResponse(
      (r) => r.url().includes('/api/me/available-equipment') && new URL(r.url()).searchParams.get('page') === '2',
    );
    g.release();
    await (await stale).finished();
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await settle(page);
    // 古い2ページ目の備品（A021〜A025 と A090）は、足されない。「さらに表示」は、まだ出ている
    await expect(cards(page)).toHaveCount(20);
    await expect(page.getByRole('button', { name: 'さらに表示' })).toBeVisible();
  });

  test('「さらに表示」の間にページの境目がずれて同じ備品が2回返っても、1回だけ出す', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    // 1ページ目を出したあとで、先頭の1件が借りられ、2ページ目の先頭が A020（1ページ目の最後と同じ）になる
    mock.all = [...mock.all.slice(0, 20), ...mock.all.slice(19)];
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect(card(page, 'A021')).toBeVisible();
    await expect(card(page, 'A020')).toHaveCount(1);
  });

  test('「さらに表示」が失敗：赤の帯（S-19 にはしない）。ここまでの一覧は残り、押し直せる', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    mock.listReply = { status: 500, message: SYSTEM_ERROR };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expectError(page, SYSTEM_ERROR);
    await expect(page.getByTestId('error-page')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(20);
    await expect(page.getByRole('button', { name: 'さらに表示' })).toBeEnabled();
    mock.listReply = null;
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect(cards(page)).toHaveCount(25);
    // 押したときに、前の帯は消える
    await expect(bar(page)).toHaveCount(0);
  });

  test('「さらに表示」が 403：赤の帯「この操作を行う権限がありません。」。一覧はそのまま', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    mock.listReply = { status: 403, message: 'この操作を行う権限がありません。' };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expectError(page, 'この操作を行う権限がありません。');
    await expect(cards(page)).toHaveCount(20);
  });

  test('「さらに表示」が 503・400（そのほか）：赤の帯にサーバーの文を出す。一覧はそのまま', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    const busy = 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。';
    mock.listReply = { status: 503, message: busy };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expectError(page, busy);
    await expect(cards(page)).toHaveCount(20);
    mock.listReply = { status: 400, message: '入力内容に誤りがあります。' };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expectError(page, '入力内容に誤りがあります。');
    await expect(cards(page)).toHaveCount(20);
  });

  test('「さらに表示」がつながらない：赤の帯に「問題が発生しました。…」。一覧はそのまま、押し直せる', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    mock.listNetworkDown = true;
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expectError(page, SYSTEM_ERROR);
    await expect(cards(page)).toHaveCount(20);
    await expect(page.getByRole('button', { name: 'さらに表示' })).toBeEnabled();
  });

  test('「さらに表示」が 401（ログインが切れた）：ログイン画面に移る', async ({ page }) => {
    const mock = await openBorrow(page, many(25));
    mock.listReply = { status: 401, message: 'ログインしてください。' };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('S-06 備品を借りる：借りる', () => {
  test('「借りる」のダイアログ：借りる備品と今日の貸出日（日本時間）が出て、返却予定日は空。日付を選ぶ欄は、今日より前を選べない', async ({ page }) => {
    await openBorrow(page, [equip(1), equip(3)]);
    const dialog = await openDialog(page, 'A003');
    await expect(dialog).toContainText(/借りる備品[\s　]+A003　PC　Lenovo ThinkPad X3/);
    await expect(dialog).toContainText(new RegExp(`貸出日[\\s　]+${japanDate().replaceAll('-', '/')}`));
    const dueOn = dialog.getByLabel('返却予定日');
    await expect(dueOn).toHaveValue('');
    await expect(dueOn).toHaveAttribute('type', 'date');
    await expect(dueOn).toHaveAttribute('min', japanDate());
    await expect(dueOn).toHaveAttribute('max', '9999-12-31');
    await expect(dialog.getByRole('button', { name: 'キャンセル' })).toBeVisible();
  });

  test('「キャンセル」で閉じ、入力した返却予定日は捨てられる（開き直すと空）。何も送らない', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    let dialog = await openDialog(page, 'A001');
    await dialog.getByLabel('返却予定日').fill(japanDate(10));
    await dialog.getByRole('button', { name: 'キャンセル' }).click();
    await expect(dialog).toHaveCount(0);
    dialog = await openDialog(page, 'A001');
    await expect(dialog.getByLabel('返却予定日')).toHaveValue('');
    expect(mock.loanBodies).toEqual([]);
  });

  test('Esc でも閉じられ、何も送らない', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    const dialog = await openDialog(page, 'A001');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(mock.loanBodies).toEqual([]);
  });

  test('窓の外を押しても閉じ、入力した返却予定日は捨てられる。何も送らない', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    let dialog = await openDialog(page, 'A001');
    await dialog.getByLabel('返却予定日').fill(japanDate(10));
    await page.mouse.click(5, 5);
    await expect(dialog).toHaveCount(0);
    dialog = await openDialog(page, 'A001');
    await expect(dialog.getByLabel('返却予定日')).toHaveValue('');
    expect(mock.loanBodies).toEqual([]);
  });

  test('キーワードを打った直後（0.4秒たつ前）に「借りる」を押しても、ダイアログは開く。待っていた読み直しはそのまま動き、一覧が変わっても、ダイアログは開いたまま・中身はそのまま', async ({ page }) => {
    await page.clock.install();
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    await freezeClock(page);
    await keywordBox(page).fill('A002');
    await settle(page);
    // 0.4秒がたつ前に、A001 の「借りる」を押す
    const dialog = await openDialog(page, 'A001');
    await expect(dialog).toContainText(/借りる備品[\s　]+A001　PC　Lenovo ThinkPad X1/);
    expect(mock.queries).toHaveLength(mock.initialQueries);
    // 0.4秒がたって、待っていた読み直しが動く。裏の一覧は A002 だけになる
    await page.clock.runFor(400);
    await expect.poll(() => mock.queries.at(-1)?.keyword).toBe('A002');
    await expect(cards(page)).toHaveCount(1);
    await expect(card(page, 'A002')).toHaveCount(1);
    // ダイアログは閉じず、中身も A001 のまま
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/借りる備品[\s　]+A001　PC　Lenovo ThinkPad X1/);
    // 押すと、A001 の ID を送る
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(page).toHaveURL('/my-equipment');
    expect(mock.loanBodies).toEqual([{ equipmentId: 201, dueOn: null }]);
  });

  test('返却予定日を入れずに借りる：備品の ID と null を送る（貸出日・借用者は送らない）。「借りました（A003）」が出て、S-05 に移り、借りた備品が出る', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(3)]);
    const dialog = await openDialog(page, 'A003');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(page).toHaveURL('/my-equipment');
    await expectSuccess(page, '借りました（A003）');
    expect(mock.loanBodies).toEqual([{ equipmentId: 203, dueOn: null }]);
    await expect(page.getByRole('heading', { name: '自分の備品' })).toBeVisible();
    await expect(page.getByTestId('my-equipment-card').filter({ hasText: 'A003' })).toBeVisible();
    // S-05 は、借りたあとに一覧（B-01）を読み直している。
    // 「確認済み」で出ること（貸出を登録した日が最終確認日になること）は、ここでは確かめない：差し替えた返事が最初から「確認済み」を返すため、S-06 の確かめにならない。
    // Server の実装ができたあとに、API のテストと、本物のサーバーでの確かめで確かめる
    expect(mock.myLoanGets).toBeGreaterThan(0);
  });

  test('返却予定日を入れて借りる：その日付を送る。今日の日付も通る', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    let dialog = await openDialog(page, 'A001');
    await dialog.getByLabel('返却予定日').fill(japanDate(30));
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expectSuccess(page, '借りました（A001）');
    expect(mock.loanBodies).toEqual([{ equipmentId: 201, dueOn: japanDate(30) }]);

    // 今日の日付（境目）も通る
    await page.goto('/borrow');
    await expect(cards(page)).toHaveCount(1);
    dialog = await openDialog(page, 'A002');
    await dialog.getByLabel('返却予定日').fill(japanDate());
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expectSuccess(page, '借りました（A002）');
    expect(mock.loanBodies.at(-1)).toEqual({ equipmentId: 202, dueOn: japanDate() });
  });

  test('返却予定日が今日より前：入力欄のすぐ下に文が出て、送らない。ダイアログは開いたまま。入力を変えると文は消える', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    const dialog = await openDialog(page, 'A001');
    const dueOn = dialog.getByLabel('返却予定日');
    await dueOn.fill(japanDate(-1));
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    // 文は、入力欄に結び付いている（入力欄の説明として読まれる）。全文が同じ
    await expect(dueOn).toHaveAccessibleDescription(DUE_ON_MESSAGE);
    await expect(dialog.getByText(DUE_ON_MESSAGE)).toBeVisible();
    await expect(dueOn).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog).toBeVisible();
    expect(mock.loanBodies).toEqual([]);
    await dueOn.fill(japanDate(1));
    await expect(dueOn).toHaveAccessibleDescription('');
    await expect(dueOn).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('返却予定日が5桁の年：同じ文が出て、送らない（Chrome の日付欄は、5桁の年も受け取るため）', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    const dialog = await openDialog(page, 'A001');
    const dueOn = dialog.getByLabel('返却予定日');
    // fill は「年は4桁」の形でないと受け付けないので、日付欄の値を直接入れて、入力のイベントを起こす
    await dueOn.evaluate((el: HTMLInputElement) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(el, '12345-01-01');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(dueOn).toHaveValue('12345-01-01');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(dueOn).toHaveAccessibleDescription(DUE_ON_MESSAGE);
    await expect(dialog.getByText(DUE_ON_MESSAGE)).toBeVisible();
    expect(mock.loanBodies).toEqual([]);
  });

  test('返却予定日を途中までしか入れていない（日付として読めない）：同じ文が出て、送らない', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    const dialog = await openDialog(page, 'A001');
    const dueOn = dialog.getByLabel('返却予定日');
    // 日付欄の最初の区切り（月）だけを入れる。年と日は空のまま
    await dueOn.focus();
    await page.keyboard.type('12');
    await expect(dueOn).toHaveValue('');
    expect(await dueOn.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(dueOn).toHaveAccessibleDescription(DUE_ON_MESSAGE);
    await expect(dialog.getByText(DUE_ON_MESSAGE)).toBeVisible();
    expect(mock.loanBodies).toEqual([]);
  });

  test('二重押し：送っている間は「借りる」が押せず、押し直しても送らない。キャンセル・Esc・窓の外でも閉じない。終わると S-05 に移る', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    const g = gate();
    mock.loanGate = g.promise;
    const dialog = await openDialog(page, 'A001');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '借りる', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
    await dialog.getByRole('button', { name: '借りる', exact: true }).click({ force: true });
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    // 「閉じないこと」を確かめるため、決まった時間だけ待つ（閉じる動きは0.2秒ほど。その間は、閉じかけでも見えてしまう）
    await page.waitForTimeout(600);
    await expect(dialog).toBeVisible();
    g.release();
    await expect(page).toHaveURL('/my-equipment');
    await expectSuccess(page, '借りました（A001）');
    expect(mock.loanBodies).toHaveLength(1);
  });

  test('帯：ダイアログを開くと、前の帯（赤）が消える', async ({ page }) => {
    const mock = await openBorrow(page, [...Array.from({ length: 25 }, (_, i) => equip(i + 1))]);
    mock.listReply = { status: 500, message: SYSTEM_ERROR };
    await page.getByRole('button', { name: 'さらに表示' }).click();
    await expectError(page, SYSTEM_ERROR);
    await openDialog(page, 'A001');
    await expect(bar(page)).toHaveCount(0);
  });
});

test.describe('S-06 備品を借りる：日本時間の今日', () => {
  // 日本時間と PC の時間帯がずれていても、貸出日と日付欄の下限は、日本時間の今日にする（画面設計 4章）
  test.use({ timezoneId: 'America/New_York' });

  test('日本が11月26日の0時30分（ニューヨークは11月25日の10時30分）のとき、貸出日は11月26日。今日（11月26日）は通り、11月25日は誤り', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-25T15:30:00Z'));
    const mock = await openBorrow(page, [equip(1)]);
    const dialog = await openDialog(page, 'A001');
    await expect(dialog).toContainText(/貸出日[\s　]+2026\/11\/26/);
    const dueOn = dialog.getByLabel('返却予定日');
    await expect(dueOn).toHaveAttribute('min', '2026-11-26');
    await dueOn.fill('2026-11-25');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(dueOn).toHaveAccessibleDescription(DUE_ON_MESSAGE);
    await expect(dialog.getByText(DUE_ON_MESSAGE)).toBeVisible();
    expect(mock.loanBodies).toEqual([]);
    await dueOn.fill('2026-11-26');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(page).toHaveURL('/my-equipment');
    expect(mock.loanBodies).toEqual([{ equipmentId: 201, dueOn: '2026-11-26' }]);
  });
});

test.describe('S-06 備品を借りる：借りるのに失敗したとき', () => {
  async function tryBorrow(page: Page, mock: Mock, reply: Reply | null, options: { networkDown?: boolean } = {}) {
    mock.loanReply = reply;
    mock.networkDown = options.networkDown ?? false;
    const dialog = await openDialog(page, 'A001');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    return dialog;
  }

  test('400（返却予定日。サーバーの今日と食い違った）：ダイアログを開いたまま、入力欄のすぐ下にサーバーの文を出す。一覧は読み直さない', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    const dialog = await tryBorrow(page, mock, {
      status: 400,
      message: '入力内容に誤りがあります。',
      errors: [{ field: 'dueOn', message: DUE_ON_MESSAGE }],
    });
    const dueOn = dialog.getByLabel('返却予定日');
    await expect(dueOn).toHaveAccessibleDescription(DUE_ON_MESSAGE);
    await expect(dialog.getByText(DUE_ON_MESSAGE)).toBeVisible();
    await expect(dueOn).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    expect(mock.queries).toHaveLength(before);
    // 入力し直して、もう一度押せる
    mock.loanReply = null;
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(page).toHaveURL('/my-equipment');
  });

  test('400（備品が管理中でなくなった）：赤の帯「この備品は借りられません。総務へお問い合わせください。」を出し、ダイアログを閉じ、一覧を最新にする', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    mock.all = [equip(2)];
    await tryBorrow(page, mock, { status: 400, message: 'この備品は借りられません。総務へお問い合わせください。' });
    await expectError(page, 'この備品は借りられません。総務へお問い合わせください。');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(1);
    await expect(card(page, 'A001')).toHaveCount(0);
    expect(mock.queries.length).toBe(before + 1);
    expect(mock.queries.at(-1)?.page).toBe('1');
  });

  test('400（errors なし。送った形の誤り）：赤の帯にサーバーの文「入力内容に誤りがあります。」を出し、ダイアログを閉じ、一覧を最新にする', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    await tryBorrow(page, mock, { status: 400, message: '入力内容に誤りがあります。' });
    await expectError(page, '入力内容に誤りがあります。');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
    expect(mock.queries.length).toBe(before + 1);
  });

  test('409（先にほかの人が借りた）：赤の帯「この備品はすでに貸し出されています」を出し、ダイアログを閉じ、一覧を最新にする', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    mock.all = [equip(2)];
    await tryBorrow(page, mock, { status: 409, message: 'この備品はすでに貸し出されています' });
    await expectError(page, 'この備品はすでに貸し出されています');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(1);
    expect(mock.queries.length).toBe(before + 1);
  });

  test('一覧を最新にするとき、探す条件はそのまま、読み直しの間は一覧と件数を隠す', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2, { categoryName: 'モニター' }), equip(3, { categoryName: 'モニター' })]);
    await chooseCategory(page, 'モニター');
    await expect(cards(page)).toHaveCount(2);
    mock.all = mock.all.filter((e) => e.managementNo !== 'A002');
    const g = gate();
    mock.listGate = () => g.promise;
    mock.loanReply = { status: 409, message: 'この備品はすでに貸し出されています' };
    const dialog = await openDialog(page, 'A002');
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expectError(page, 'この備品はすでに貸し出されています');
    await expect(page.getByTestId('borrow-loading')).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByTestId('borrow-count')).toHaveCount(0);
    g.release();
    await expect(cards(page)).toHaveCount(1);
    await expect(categorySelect(page)).toHaveText('モニター');
    expect(mock.queries.at(-1)).toEqual({ keyword: null, categoryId: '2', page: '1' });
  });

  test('一覧を最新にする読み直しが失敗：S-19（赤の帯ではなく、システムの不具合の画面）', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    mock.loanReply = { status: 409, message: 'この備品はすでに貸し出されています' };
    const dialog = await openDialog(page, 'A001');
    // 借りるは 409 になり、そのあとの読み直しは 500 になる
    mock.listReply = { status: 500, message: SYSTEM_ERROR };
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
    await expect(cards(page)).toHaveCount(0);
  });

  test('401（ログインが切れた）：ログイン画面に移る', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    await tryBorrow(page, mock, { status: 401, message: 'ログインしてください。' });
    await expect(page).toHaveURL(/\/login/);
  });

  test('403（権限がなくなった）：赤の帯「この操作を行う権限がありません。」。ダイアログを閉じ、一覧はそのまま（読み直さない）', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    await tryBorrow(page, mock, { status: 403, message: 'この操作を行う権限がありません。' });
    await expectError(page, 'この操作を行う権限がありません。');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
    expect(mock.queries).toHaveLength(before);
  });

  test('503（ほかの人の操作と重なった）：赤の帯「ただいま操作が重なっています。…」。ダイアログを閉じ、一覧はそのまま', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    await tryBorrow(page, mock, {
      status: 503,
      message: 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。',
    });
    await expectError(page, 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
    expect(mock.queries).toHaveLength(before);
  });

  test('500：赤の帯。ダイアログを閉じ、一覧はそのまま', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    const before = mock.queries.length;
    await tryBorrow(page, mock, { status: 500, message: SYSTEM_ERROR });
    await expectError(page, SYSTEM_ERROR);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
    expect(mock.queries).toHaveLength(before);
  });

  test('つながらないとき：画面設計の「問題が発生しました。…」を赤の帯に出す。一覧はそのまま', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2)]);
    await tryBorrow(page, mock, null, { networkDown: true });
    await expectError(page, SYSTEM_ERROR);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
  });

  test('失敗のあとにまた「借りる」を開くと、返却予定日は空・前の帯は消える', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1)]);
    mock.loanReply = { status: 500, message: SYSTEM_ERROR };
    let dialog = await openDialog(page, 'A001');
    await dialog.getByLabel('返却予定日').fill(japanDate(5));
    await dialog.getByRole('button', { name: '借りる', exact: true }).click();
    await expectError(page, SYSTEM_ERROR);
    dialog = await openDialog(page, 'A001');
    await expect(dialog.getByLabel('返却予定日')).toHaveValue('');
    await expect(bar(page)).toHaveCount(0);
  });
});

test.describe('S-06 備品を借りる：読み込みの失敗・画面の移り方・権限とメニュー', () => {
  test('B-05 の読み込みが失敗：S-19（システムの不具合）。一覧は出さない', async ({ page }) => {
    await loginAs(page, 'ippan');
    const mock = await mockBorrow(page, [equip(1)]);
    mock.listReply = { status: 500, message: SYSTEM_ERROR };
    await page.goto('/borrow');
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
    await expect(cards(page)).toHaveCount(0);
  });

  for (const [status, text] of [
    [403, 'このページを見る権限がありません。'],
    [404, 'ページが見つかりません。'],
  ] as const) {
    test(`B-05 の読み込みが ${status}：S-19（「${text}」）`, async ({ page }) => {
      await loginAs(page, 'ippan');
      const mock = await mockBorrow(page, [equip(1)]);
      mock.listReply = { status, message: 'サーバーの文' };
      await page.goto('/borrow');
      await expect(page.getByTestId('error-page')).toHaveText(text);
      await expect(cards(page)).toHaveCount(0);
    });
  }

  test('B-05 の読み込みが 401（ログインが切れた）：ログイン画面に移る', async ({ page }) => {
    await loginAs(page, 'ippan');
    const mock = await mockBorrow(page, [equip(1)]);
    mock.listReply = { status: 401, message: 'ログインしてください。' };
    await page.goto('/borrow');
    await expect(page).toHaveURL(/\/login/);
  });

  test('K-01（種別の選択肢）の読み込みが失敗：S-19', async ({ page }) => {
    await loginAs(page, 'ippan');
    const mock = await mockBorrow(page, [equip(1)]);
    mock.categoriesReply = { status: 500, message: SYSTEM_ERROR };
    await page.goto('/borrow');
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
  });

  test('探す条件を変えたあとの読み込みが失敗：S-19', async ({ page }) => {
    const mock = await openBorrow(page, [equip(1), equip(2, { categoryName: 'モニター' })]);
    mock.listReply = { status: 500, message: SYSTEM_ERROR };
    await chooseCategory(page, 'モニター');
    await expect(page.getByTestId('error-page')).toHaveText(SYSTEM_ERROR);
  });

  test('「< 自分の備品に戻る」を押すと S-05 に移る', async ({ page }) => {
    await openBorrow(page, [equip(1)]);
    await page.getByRole('button', { name: '< 自分の備品に戻る' }).click();
    await expect(page).toHaveURL('/my-equipment');
    await expect(page.getByRole('heading', { name: '自分の備品' })).toBeVisible();
  });

  test('S-05 の「＋ 備品を借りる」を押すと S-06 が開き、探す条件は空で始まる', async ({ page }) => {
    await loginAs(page, 'ippan');
    await mockBorrow(page, [equip(1)]);
    await page.getByRole('button', { name: '＋ 備品を借りる' }).click();
    await expect(page).toHaveURL('/borrow');
    await expect(page.getByRole('heading', { name: '備品を借りる' })).toBeVisible();
    await expect(keywordBox(page)).toHaveValue('');
    await expect(categorySelect(page)).toHaveText('すべて');
  });

  test('メニューに「備品を借りる」が出て、押すと S-06 が開く（本物のログイン）', async ({ page }, testInfo) => {
    await loginAs(page, 'ippan');
    await mockBorrow(page, [equip(1)]);
    if (testInfo.project.name === 'smartphone') {
      await page.getByRole('button', { name: 'メニュー' }).click();
      await page.getByRole('menuitem', { name: '備品を借りる' }).click();
    } else {
      await page.getByTestId('header-menu').getByRole('link', { name: '備品を借りる' }).click();
    }
    await expect(page).toHaveURL('/borrow');
    await expect(page.getByRole('heading', { name: '備品を借りる' })).toBeVisible();
  });

  /** ログイン中の人の権限項目から、いくつかを外して返す（A-03 の返事を差し替える） */
  async function withoutPermissions(page: Page, removed: string[]) {
    await page.route('**/api/auth/me', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.permissions = (json.data.permissions as string[]).filter((p) => !removed.includes(p));
      await route.fulfill({ response, json });
    });
  }

  test('「備品を借りる・返す（自分）」を持たない人には、権限がない文を出し、K-01・B-05 は読まない', async ({ page }) => {
    await loginAs(page, 'ippan');
    await withoutPermissions(page, ['LOAN_SELF']);
    const mock = await mockBorrow(page, [equip(1)]);
    await page.goto('/borrow');
    await expect(page.getByTestId('error-page')).toHaveText('このページを見る権限がありません。');
    await expect(cards(page)).toHaveCount(0);
    expect(mock.categoryGets).toBe(0);
    expect(mock.queries).toEqual([]);
  });

  test('「備品を借りる・返す（自分）」を持たない人には、メニューに「備品を借りる」が出ない', async ({ page }) => {
    await loginAs(page, 'ippan');
    await withoutPermissions(page, ['LOAN_SELF']);
    await page.goto('/');
    await expect(page.getByTestId('top-placeholder')).toBeVisible();
    const isMobile = (page.viewportSize()?.width ?? 1280) < 600;
    if (isMobile) {
      await page.getByRole('button', { name: 'メニュー' }).click();
      await expect(page.getByRole('menuitem', { name: '備品一覧' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: '備品を借りる' })).toHaveCount(0);
    } else {
      await expect(page.getByRole('link', { name: '備品一覧' })).toBeVisible();
      await expect(page.getByRole('link', { name: '備品を借りる' })).toHaveCount(0);
    }
  });
});
