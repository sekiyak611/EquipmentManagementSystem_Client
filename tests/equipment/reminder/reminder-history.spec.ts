// S-12 催促履歴の画面のテスト（画面設計 15章、詳細設計 equipment/reminder/S-12_催促履歴.md、テスト方針 5章）。
// 期待する結果は、実装ではなく、画面設計 15章と S-12 の詳細設計（3章の項目、4章の入力チェック、5章の操作、6章の状態、7章の送る値、8章の移り方、9章のメッセージ、10章の判断）から決めた。
//
// 画面の大きさ：S-12 は、スマートフォン優先の画面ではない（画面一覧 7章、詳細設計 1章）ので、動きのテストは PC の大きさだけで動かす。
// 詳細設計 2.3 で決めたスマートフォンの見え方は、「画面の大きさ」の組で、スマートフォンと PC の両方で確かめる（詳細設計 10章 No.12）。
//
// 本物の Server と本物のログインで確かめるもの：ログイン、権限項目（総務・一般社員）、E-03・E-04 につながること（返事の中身には頼らない）。
// それ以外は、E-03・E-04 の返事を page.route で差し替える。催促の記録は、画面の操作では作れないため（詳細設計 10章 No.12）。
// 返す中身の正しさは、Server の単体テスト（E-03・E-04）が確かめている。画面から API への送り方は、差し替えた API が受け取った値で確かめる。
import { expect, test, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

// ---- 画面設計 15章・メッセージ一覧 3章の文（一字も変えずに写したもの） ----
const MSG = {
  noRun: 'まだ催促を送っていません', // M-145
  unfinished: '（送信中か、途中で止まっています）', // M-146
  sentRange: '送った日の終わりは、始まり以降の日付を入力してください', // E00105
  notFoundUser: 'Slackのユーザーが見つかりません（メールアドレスがSlackと違う可能性があります）',
  sendFailed: 'Slackへの送信に失敗しました',
  forbiddenPage: 'このページを見る権限がありません。',
  system: '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。',
};

type Latest = { startedAt: string; finishedAt: string | null; totalCount: number; successCount: number; failureCount: number };
type Item = {
  id: number;
  sentAt: string;
  recipientName: string;
  managementNos: string[];
  result: 'SUCCESS' | 'FAILURE';
  failureReason: string | null;
};
type Reply = { status: number; message: string } | 'disconnected';

/** 画面設計 15章の例：2026/11/25（水）9:00 に 12人へ送り、11人に成功、1人に失敗 */
function latestRun(overrides: Partial<Latest> = {}): Latest {
  return {
    startedAt: '2026-11-25T09:00:00+09:00',
    finishedAt: '2026-11-25T09:00:18+09:00',
    totalCount: 12,
    successCount: 11,
    failureCount: 1,
    ...overrides,
  };
}
/** 画面レイアウトの絵の2行（失敗が先＝サーバーが返した順） */
const failedItem: Item = {
  id: 52,
  sentAt: '2026-11-25T09:00:03+09:00',
  recipientName: '佐藤次郎',
  managementNos: ['A002', 'B005'],
  result: 'FAILURE',
  failureReason: MSG.notFoundUser,
};
const succeededItem: Item = {
  id: 51,
  sentAt: '2026-11-25T09:00:00+09:00',
  recipientName: '山田太郎',
  managementNos: ['A001'],
  result: 'SUCCESS',
  failureReason: null,
};
/** n 件の記録（新しい id が先） */
function manyItems(n: number): Item[] {
  return Array.from({ length: n }, (_, i) => ({ ...succeededItem, id: 1000 + n - i, recipientName: `社員${String(i + 1).padStart(3, '0')}` }));
}

type Mock = {
  /** E-03 が返す data。null は、まだ1度も催促していない */
  latest: Latest | null;
  /** E-04 が返す記録（50件ずつに分けて返す） */
  items: Item[];
  /** E-03 が呼ばれた回数 */
  latestCalls: number;
  /** E-04 が受け取った探す条件（? の後ろの値。呼ばれた順） */
  listQueries: Record<string, string>[];
  /** 入れると、E-03・E-04 はエラーを返す（つながらないときは 'disconnected'） */
  latestError: Reply | null;
  listError: Reply | null;
  /** 入れると、開けるまで返事を出さない */
  latestGate: Promise<void> | null;
  listGate: Promise<void> | null;
};

const ok = (data: unknown) => ({ status: 200, message: '処理が正常に完了しました。', data, errors: null });

function respond(route: Route, error: Reply | null, data: unknown) {
  if (error === 'disconnected') {
    return route.abort('connectionrefused');
  }
  return route.fulfill({
    status: error ? error.status : 200,
    contentType: 'application/json',
    body: JSON.stringify(error ? { status: error.status, message: error.message, data: null, errors: null } : ok(data)),
  });
}

/** 返事を出す時を、テストが決めるための門 */
function gate(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** E-03・E-04 を差し替える。画面を開く前に呼ぶ */
async function mockApis(page: Page, overrides: Partial<Mock> = {}): Promise<Mock> {
  const mock: Mock = {
    latest: latestRun(),
    items: [failedItem, succeededItem],
    latestCalls: 0,
    listQueries: [],
    latestError: null,
    listError: null,
    latestGate: null,
    listGate: null,
    ...overrides,
  };
  await page.route('**/api/reminder-runs/latest', async (route) => {
    mock.latestCalls += 1;
    await mock.latestGate;
    await respond(route, mock.latestError, mock.latest);
  });
  await page.route(/\/api\/reminder-logs(\?.*)?$/, async (route) => {
    const query = Object.fromEntries(new URL(route.request().url()).searchParams);
    mock.listQueries.push(query);
    await mock.listGate;
    const pageNo = Number(query.page ?? '1');
    await respond(route, mock.listError, {
      items: mock.items.slice((pageNo - 1) * 50, pageNo * 50),
      page: pageNo,
      size: 50,
      totalCount: mock.items.length,
      totalPages: Math.ceil(mock.items.length / 50),
    });
  });
  return mock;
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const latestLine = (page: Page) => page.getByTestId('reminder-latest');
const count = (page: Page) => page.getByTestId('reminder-log-count');
const table = (page: Page) => page.getByTestId('reminder-log-table');
const rows = (page: Page) => page.getByTestId('reminder-log-row');
const loading = (page: Page) => page.getByTestId('reminder-log-loading');
const pagination = (page: Page) => page.getByRole('navigation', { name: 'pagination navigation' });
const errorPage = (page: Page) => page.getByTestId('error-page');
const sentFromBox = (page: Page) => page.getByLabel('送った日', { exact: true });
const sentToBox = (page: Page) => page.getByLabel('送った日（終わり）');
const resultBox = (page: Page) => page.getByRole('combobox', { name: '結果' });
const nameBox = (page: Page) => page.getByLabel('宛先の氏名');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const cellTexts = (page: Page, rowNo: number) => rows(page).nth(rowNo).getByRole('cell');

/** 画面のアドレスの ? の後ろ */
const expectSearch = (page: Page, expected: Record<string, string>) =>
  expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual(expected);
/** E-04 が最後に受け取った探す条件 */
const expectLastQuery = (mock: Mock, expected: Record<string, string>) => expect.poll(() => mock.listQueries.at(-1)).toEqual(expected);

async function pickResult(page: Page, label: 'すべて' | '成功' | '失敗') {
  await resultBox(page).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

/** 総務としてログインし、E-03・E-04 を差し替えて、S-12 を開く（直近の結果と一覧が出るまで待つ） */
async function open(page: Page, overrides: Partial<Mock> = {}, path = '/reminders'): Promise<Mock> {
  await loginAs(page, 'soumu');
  const mock = await mockApis(page, overrides);
  await page.goto(path);
  await expect(heading(page)).toHaveText('催促履歴');
  await expect(latestLine(page)).toBeVisible();
  await expect(count(page)).toBeVisible();
  return mock;
}

/** 直近の結果の行を、そのままの文字で比べる（toHaveText は全角の空白を半角とそろえるので、使わない） */
const expectLatest = (page: Page, text: string) => expect.poll(() => latestLine(page).textContent()).toBe(text);

/** 文字の色が、エラーの色（MUI の error）と同じか */
const colorOf = (page: Page) => latestLine(page).evaluate((el) => getComputedStyle(el).color);
const ERROR_COLOR = 'rgb(211, 47, 47)';

test.describe('S-12 催促履歴（PC）', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'S-12 は PC を前提にした画面（画面一覧 7章）。見え方は「画面の大きさ」の組で、両方の大きさで確かめる');
  });

  test('差し替えなしで開くと、本物の Server の E-03・E-04 を読んで、直近の結果の行と件数が出る', async ({ page }) => {
    await loginAs(page, 'soumu');
    await page.goto('/reminders');
    await expect(heading(page)).toHaveText('催促履歴');
    await expect(latestLine(page)).toBeVisible();
    await expect(count(page)).toHaveText(/^\d+件$/);
    await expect(errorPage(page)).toHaveCount(0);
  });

  test.describe('直近の催促の結果（3章 No.2〜4、6章）', () => {
    test('画面設計の例の形で出る。失敗があるので、行が赤字', async ({ page }) => {
      await open(page);
      await expectLatest(page, '2026/11/25（水）9:00　送った人 12人（成功 11人・失敗 1人）');
      expect(await colorOf(page)).toBe(ERROR_COLOR);
    });

    test('失敗が0人なら、赤字にしない', async ({ page }) => {
      await open(page, { latest: latestRun({ successCount: 12, failureCount: 0 }) });
      await expectLatest(page, '2026/11/25（水）9:00　送った人 12人（成功 12人・失敗 0人）');
      expect(await colorOf(page)).not.toBe(ERROR_COLOR);
    });

    test('宛先が0人だった回も、例の形のまま0人で出す（10章 No.5）', async ({ page }) => {
      await open(page, { latest: latestRun({ totalCount: 0, successCount: 0, failureCount: 0 }), items: [] });
      await expectLatest(page, '2026/11/25（水）9:00　送った人 0人（成功 0人・失敗 0人）');
      expect(await colorOf(page)).not.toBe(ERROR_COLOR);
    });

    test('時は先頭の0なし、分は2桁（14:05）', async ({ page }) => {
      await open(page, { latest: latestRun({ startedAt: '2026-12-25T14:05:00+09:00' }) });
      await expectLatest(page, '2026/12/25（金）14:05　送った人 12人（成功 11人・失敗 1人）');
    });

    test('送っている途中か途中で止まった回（finishedAt が null）は、後ろに文を続ける', async ({ page }) => {
      await open(page, { latest: latestRun({ finishedAt: null }) });
      await expectLatest(page, `2026/11/25（水）9:00　送った人 12人（成功 11人・失敗 1人）${MSG.unfinished}`);
      expect(await colorOf(page)).toBe(ERROR_COLOR);
    });

    test('まだ1度も催促していないときは「まだ催促を送っていません」。探す条件と一覧は出る（0件）', async ({ page }) => {
      await open(page, { latest: null, items: [] });
      await expect(latestLine(page)).toHaveText(MSG.noRun);
      expect(await colorOf(page)).not.toBe(ERROR_COLOR);
      await expect(button(page, '検索')).toBeVisible();
      await expect(count(page)).toHaveText('0件');
      await expect(table(page)).toBeVisible();
    });

    test('読み込み中は、直近の結果の行を出さない（「まだ催促を送っていません」を先に出さない）', async ({ page }) => {
      const wait = gate();
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, { latestGate: wait.promise });
      await page.goto('/reminders');
      await expect(rows(page)).toHaveCount(2);
      await expect.poll(() => mock.latestCalls).toBeGreaterThan(0);
      await expect(latestLine(page)).toHaveCount(0);
      await expect(page.getByText(MSG.noRun)).toHaveCount(0);
      wait.release();
      await expect(latestLine(page)).toBeVisible();
    });

    test('探す条件を変えても、直近の結果は読み直さない（5章）', async ({ page }) => {
      const mock = await open(page);
      const before = mock.latestCalls;
      await pickResult(page, '失敗');
      await expectLastQuery(mock, { result: 'FAILURE' });
      await expect(count(page)).toBeVisible();
      expect(mock.latestCalls).toBe(before);
    });
  });

  test.describe('一覧の表示（3章 No.13〜19、6章）', () => {
    test('見出し・5列・件数が出て、行はサーバーが返した順。管理番号は「、」でつなぐ', async ({ page }) => {
      await open(page);
      await expect(count(page)).toHaveText('2件');
      await expect(page.getByRole('columnheader')).toHaveText(['送った日時', '宛先', '対象の備品', '結果', '失敗の理由']);
      await expect(rows(page)).toHaveCount(2);
      await expect(cellTexts(page, 0)).toHaveText(['2026/11/25 9:00', '佐藤次郎', 'A002、B005', '失敗', MSG.notFoundUser]);
      await expect(cellTexts(page, 1)).toHaveText(['2026/11/25 9:00', '山田太郎', 'A001', '成功', '―']);
    });

    test('行も管理番号も、画面で並べ替えず、返った順のまま出す（3章 No.14・16）', async ({ page }) => {
      await open(page, {
        items: [
          { ...succeededItem, sentAt: '2026-10-23T09:00:00+09:00' },
          { ...failedItem, managementNos: ['B005', 'A002'] },
        ],
      });
      await expect(cellTexts(page, 0)).toHaveText(['2026/10/23 9:00', '山田太郎', 'A001', '成功', '―']);
      await expect(cellTexts(page, 1)).toHaveText(['2026/11/25 9:00', '佐藤次郎', 'B005、A002', '失敗', MSG.notFoundUser]);
    });

    test('管理番号がない記録は「―」。失敗の理由は、サーバーの文をそのまま出す', async ({ page }) => {
      await open(page, { items: [{ ...failedItem, managementNos: [], failureReason: MSG.sendFailed, sentAt: '2026-12-25T10:30:00+09:00' }] });
      await expect(cellTexts(page, 0)).toHaveText(['2026/12/25 10:30', '佐藤次郎', '―', '失敗', MSG.sendFailed]);
    });

    test('管理番号はリンクにしない。失敗の行に色を付けない（10章 No.7・No.8）', async ({ page }) => {
      await open(page);
      await expect(table(page).getByRole('link')).toHaveCount(0);
      const colors = await rows(page).getByRole('cell').evaluateAll((cells) => cells.map((c) => getComputedStyle(c).color));
      expect(new Set(colors).size).toBe(1);
      expect(colors[0]).not.toBe(ERROR_COLOR);
    });

    test('送り直すなどの操作はない。画面の中のボタンは「検索」と「条件をクリア」だけ', async ({ page }) => {
      await open(page);
      await expect(page.getByRole('main').getByRole('button')).toHaveText(['検索', '条件をクリア']);
    });

    test('読み込み中は、探す条件は出したまま、件数と表の代わりに読み込み中の印', async ({ page }) => {
      const wait = gate();
      await loginAs(page, 'soumu');
      await mockApis(page, { listGate: wait.promise });
      await page.goto('/reminders');
      await expect(loading(page)).toBeVisible();
      await expect(button(page, '検索')).toBeVisible();
      await expect(count(page)).toHaveCount(0);
      await expect(table(page)).toHaveCount(0);
      wait.release();
      await expect(rows(page)).toHaveCount(2);
      await expect(loading(page)).toHaveCount(0);
    });

    test('条件を変えて読み直す間は、前の条件の件数と表を出さない', async ({ page }) => {
      const mock = await open(page);
      const wait = gate();
      mock.listGate = wait.promise;
      await pickResult(page, '成功');
      await expect(loading(page)).toBeVisible();
      await expect(count(page)).toHaveCount(0);
      await expect(table(page)).toHaveCount(0);
      wait.release();
      await expect(table(page)).toBeVisible();
    });

    test('0件は「0件」と列の見出しだけの表。ページの切り替えは出さない', async ({ page }) => {
      await open(page, { items: [] });
      await expect(count(page)).toHaveText('0件');
      await expect(page.getByRole('columnheader')).toHaveCount(5);
      await expect(rows(page)).toHaveCount(0);
      await expect(pagination(page)).toHaveCount(0);
    });
  });

  test.describe('ページの切り替え（5章 No.5、6章）', () => {
    test('50件までは、切り替えを出さない', async ({ page }) => {
      await open(page, { items: manyItems(50) });
      await expect(rows(page)).toHaveCount(50);
      await expect(pagination(page)).toHaveCount(0);
    });

    test('51件以上は切り替えが出て、2ページ目を押すと、URL と E-04 に page=2 が付き、画面の先頭に戻る', async ({ page }) => {
      const mock = await open(page, { items: manyItems(51) });
      await expect(count(page)).toHaveText('51件');
      // 2ページ目は短くて、呼ばなくても先頭になるので、呼び出しそのものを記録して確かめる
      await page.evaluate(() => {
        const w = window as unknown as { scrollCalls: unknown[] };
        w.scrollCalls = [];
        window.scrollTo = ((options: unknown) => {
          w.scrollCalls.push(options);
        }) as typeof window.scrollTo;
      });
      await page.getByRole('button', { name: 'Go to page 2' }).click();
      await expectSearch(page, { page: '2' });
      await expectLastQuery(mock, { page: '2' });
      await expect(rows(page)).toHaveCount(1);
      expect(await page.evaluate(() => (window as unknown as { scrollCalls: unknown[] }).scrollCalls)).toEqual([{ top: 0 }]);
    });

    test('範囲外のページは、最後のページに直して読み直す（履歴は置き換える）', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, { items: manyItems(51) });
      await page.goto('/reminders?page=9');
      await expectSearch(page, { page: '2' });
      await expect(rows(page)).toHaveCount(1);
      await expectLastQuery(mock, { page: '2' });
      await page.goBack();
      await expect(page).toHaveURL('/equipment');
    });

    test('2ページ目から検索すると、1ページ目に戻る', async ({ page }) => {
      const mock = await open(page, { items: manyItems(51) }, '/reminders?page=2');
      await nameBox(page).fill('社員');
      await button(page, '検索').click();
      await expectSearch(page, { recipientName: '社員' });
      await expectLastQuery(mock, { recipientName: '社員' });
    });

    test('2ページ目で結果を選んでも、1ページ目に戻る', async ({ page }) => {
      const mock = await open(page, { items: manyItems(51) }, '/reminders?page=2');
      await pickResult(page, '成功');
      await expectSearch(page, { result: 'SUCCESS' });
      await expectLastQuery(mock, { result: 'SUCCESS' });
    });
  });

  test.describe('ほかの条件を保つ・履歴（5章 No.2・3・5、6章）', () => {
    test('結果を選んだあとの「検索」は、結果を保つ', async ({ page }) => {
      const mock = await open(page, {}, '/reminders?result=FAILURE');
      await nameBox(page).fill('佐藤');
      await button(page, '検索').click();
      await expectSearch(page, { result: 'FAILURE', recipientName: '佐藤' });
      await expectLastQuery(mock, { result: 'FAILURE', recipientName: '佐藤' });
    });

    test('「検索」のあとに結果を選んでも、日付と氏名を保つ', async ({ page }) => {
      const mock = await open(page, {}, '/reminders?sentFrom=2026-11-01&sentTo=2026-11-30&recipientName=佐藤');
      await pickResult(page, '失敗');
      const expected = { sentFrom: '2026-11-01', sentTo: '2026-11-30', result: 'FAILURE', recipientName: '佐藤' };
      await expectSearch(page, expected);
      await expectLastQuery(mock, expected);
    });

    test('条件を付けたままページを移ると、条件を保つ。「戻る」で前のページに戻る', async ({ page }) => {
      const mock = await open(page, { items: manyItems(51) }, '/reminders?result=SUCCESS&recipientName=社員');
      await page.getByRole('button', { name: 'Go to page 2' }).click();
      await expectSearch(page, { result: 'SUCCESS', recipientName: '社員', page: '2' });
      await expectLastQuery(mock, { result: 'SUCCESS', recipientName: '社員', page: '2' });
      await expect(rows(page)).toHaveCount(1);
      await page.goBack();
      await expectSearch(page, { result: 'SUCCESS', recipientName: '社員' });
      await expect(rows(page)).toHaveCount(50);
    });

    test('範囲外のページを直すときも、条件を保つ', async ({ page }) => {
      await loginAs(page, 'soumu');
      const mock = await mockApis(page, { items: manyItems(51) });
      await page.goto('/reminders?result=SUCCESS&page=9');
      await expectSearch(page, { result: 'SUCCESS', page: '2' });
      await expectLastQuery(mock, { result: 'SUCCESS', page: '2' });
    });

    test('結果を選ぶと履歴に積む。「戻る」で前の結果に戻る', async ({ page }) => {
      const mock = await open(page);
      await pickResult(page, '失敗');
      await expectLastQuery(mock, { result: 'FAILURE' });
      await page.goBack();
      await expectSearch(page, {});
      await expect(resultBox(page)).toHaveText('すべて');
    });

    test('同じ条件でもう一度「検索」しても、履歴を積まない', async ({ page }) => {
      const mock = await open(page);
      await nameBox(page).fill('山田');
      await button(page, '検索').click();
      await expectLastQuery(mock, { recipientName: '山田' });
      await expect(count(page)).toBeVisible();
      await button(page, '検索').click();
      await page.goBack();
      await expectSearch(page, {});
    });
  });

  test.describe('探す条件（4章、5章 No.2〜4、6章）', () => {
    test('最初は、日付と氏名が空で、結果は「すべて」。E-04 には何も付けない', async ({ page }) => {
      const mock = await open(page);
      await expect(sentFromBox(page)).toHaveValue('');
      await expect(sentToBox(page)).toHaveValue('');
      await expect(resultBox(page)).toHaveText('すべて');
      await expect(nameBox(page)).toHaveValue('');
      expect(mock.listQueries.at(-1)).toEqual({});
      await resultBox(page).click();
      await expect(page.getByRole('option')).toHaveText(['すべて', '成功', '失敗']);
    });

    test('日付と氏名は、入れただけでは読まず、「検索」で条件になる（氏名は前後の空白を取り除く）', async ({ page }) => {
      const mock = await open(page);
      const before = mock.listQueries.length;
      await sentFromBox(page).fill('2026-11-01');
      await sentToBox(page).fill('2026-11-30');
      await nameBox(page).fill('　山田 ');
      expect(new URL(page.url()).search).toBe('');
      await button(page, '検索').click();
      const expected = { sentFrom: '2026-11-01', sentTo: '2026-11-30', recipientName: '山田' };
      await expectSearch(page, expected);
      await expectLastQuery(mock, expected);
      // 開いたあとの呼び出しは「検索」の1回だけ（入れただけでは読んでいない）
      expect(mock.listQueries.slice(before)).toEqual([expected]);
      await expect(nameBox(page)).toHaveValue('山田');
    });

    test('空白だけの氏名は、条件にしない（4章）', async ({ page }) => {
      const mock = await open(page);
      await sentFromBox(page).fill('2026-11-01');
      await nameBox(page).fill('　  ');
      await button(page, '検索').click();
      await expectSearch(page, { sentFrom: '2026-11-01' });
      await expectLastQuery(mock, { sentFrom: '2026-11-01' });
    });

    test('氏名の欄の Enter でも条件になる', async ({ page }) => {
      const mock = await open(page);
      await nameBox(page).fill('佐藤');
      await nameBox(page).press('Enter');
      await expectSearch(page, { recipientName: '佐藤' });
      await expectLastQuery(mock, { recipientName: '佐藤' });
    });

    test('日付の欄の Enter でも条件になる', async ({ page }) => {
      const mock = await open(page);
      await sentFromBox(page).fill('2026-11-01');
      await sentFromBox(page).press('Enter');
      await expectSearch(page, { sentFrom: '2026-11-01' });
      await expectLastQuery(mock, { sentFrom: '2026-11-01' });
    });

    test('終わりの日だけでも探せる', async ({ page }) => {
      const mock = await open(page);
      await sentToBox(page).fill('2026-11-30');
      await button(page, '検索').click();
      await expectSearch(page, { sentTo: '2026-11-30' });
      await expectLastQuery(mock, { sentTo: '2026-11-30' });
    });

    test('結果は、選ぶとすぐ条件になる。書きかけの氏名は条件にせず、欄に残す。「すべて」に戻すと外れる', async ({ page }) => {
      const mock = await open(page);
      await nameBox(page).fill('書きかけ');
      await pickResult(page, '失敗');
      await expectSearch(page, { result: 'FAILURE' });
      await expectLastQuery(mock, { result: 'FAILURE' });
      await expect(nameBox(page)).toHaveValue('書きかけ');
      await pickResult(page, '成功');
      await expectLastQuery(mock, { result: 'SUCCESS' });
      await pickResult(page, 'すべて');
      await expectSearch(page, {});
      await expectLastQuery(mock, {});
    });

    test('「条件をクリア」で、すべての欄と URL が最初に戻る', async ({ page }) => {
      const mock = await open(page, {}, '/reminders?sentFrom=2026-11-01&sentTo=2026-11-30&result=FAILURE&recipientName=山田');
      await button(page, '条件をクリア').click();
      await expectSearch(page, {});
      await expectLastQuery(mock, {});
      await expect(sentFromBox(page)).toHaveValue('');
      await expect(sentToBox(page)).toHaveValue('');
      await expect(resultBox(page)).toHaveText('すべて');
      await expect(nameBox(page)).toHaveValue('');
    });

    test('検索を押していない書きかけも、「条件をクリア」で空になる', async ({ page }) => {
      await open(page);
      await sentFromBox(page).fill('2026-11-01');
      await sentToBox(page).fill('2026-11-30');
      await nameBox(page).fill('書きかけ');
      await button(page, '条件をクリア').click();
      await expect(sentFromBox(page)).toHaveValue('');
      await expect(sentToBox(page)).toHaveValue('');
      await expect(nameBox(page)).toHaveValue('');
    });

    test('URL の条件は、欄と E-04 に入る', async ({ page }) => {
      const mock = await open(page, {}, '/reminders?sentFrom=2026-11-01&sentTo=2026-11-30&result=SUCCESS&recipientName=山田');
      await expect(sentFromBox(page)).toHaveValue('2026-11-01');
      await expect(sentToBox(page)).toHaveValue('2026-11-30');
      await expect(resultBox(page)).toHaveText('成功');
      await expect(nameBox(page)).toHaveValue('山田');
      expect(mock.listQueries.at(-1)).toEqual({ sentFrom: '2026-11-01', sentTo: '2026-11-30', result: 'SUCCESS', recipientName: '山田' });
    });

    test('ブラウザの「戻る」「進む」で、欄と一覧が URL に合う', async ({ page }) => {
      const mock = await open(page);
      await sentFromBox(page).fill('2026-11-01');
      await sentToBox(page).fill('2026-11-30');
      await nameBox(page).fill('山田');
      await button(page, '検索').click();
      const searched = { sentFrom: '2026-11-01', sentTo: '2026-11-30', recipientName: '山田' };
      await expectLastQuery(mock, searched);
      await expect(count(page)).toBeVisible();
      await page.goBack();
      await expectSearch(page, {});
      await expect(sentFromBox(page)).toHaveValue('');
      await expect(sentToBox(page)).toHaveValue('');
      await expect(nameBox(page)).toHaveValue('');
      await expectLastQuery(mock, {});
      await page.goForward();
      await expectSearch(page, searched);
      await expect(sentFromBox(page)).toHaveValue('2026-11-01');
      await expect(sentToBox(page)).toHaveValue('2026-11-30');
      await expect(nameBox(page)).toHaveValue('山田');
      await expectLastQuery(mock, searched);
    });

    test('期間の始めが終わりより後ろなら、終わりの欄の下に文を出して、検索しない', async ({ page }) => {
      const mock = await open(page);
      const before = mock.listQueries.length;
      await sentFromBox(page).fill('2026-11-30');
      await sentToBox(page).fill('2026-11-29');
      await button(page, '検索').click();
      await expect(page.getByText(MSG.sentRange, { exact: true })).toBeVisible();
      // 終わりの欄の真下に出る
      const field = (await sentToBox(page).locator('xpath=..').boundingBox())!;
      const message = (await page.getByText(MSG.sentRange, { exact: true }).boundingBox())!;
      expect(message.y).toBeGreaterThanOrEqual(field.y + field.height - 1);
      expect(Math.abs(message.x - field.x)).toBeLessThan(20);
      await expectSearch(page, {});
      expect(mock.listQueries.length).toBe(before);
    });

    test('始めと終わりが同じ日は、検索できる', async ({ page }) => {
      const mock = await open(page);
      await sentFromBox(page).fill('2026-11-30');
      await sentToBox(page).fill('2026-11-30');
      await button(page, '検索').click();
      await expectLastQuery(mock, { sentFrom: '2026-11-30', sentTo: '2026-11-30' });
      await expect(page.getByText(MSG.sentRange)).toHaveCount(0);
    });

    for (const target of ['始め', '終わり', '条件をクリア'] as const) {
      test(`期間の誤りの文は、${target === '条件をクリア' ? '「条件をクリア」を押す' : `${target}の欄を直す`}と消える`, async ({ page }) => {
        await open(page);
        await sentFromBox(page).fill('2026-11-30');
        await sentToBox(page).fill('2026-11-01');
        await button(page, '検索').click();
        await expect(page.getByText(MSG.sentRange)).toBeVisible();
        if (target === '始め') {
          await sentFromBox(page).fill('2026-10-01');
        } else if (target === '終わり') {
          await sentToBox(page).fill('2026-12-01');
        } else {
          await button(page, '条件をクリア').click();
        }
        await expect(page.getByText(MSG.sentRange)).toHaveCount(0);
      });
    }

    test('日付の欄は、始めの上限が終わりの値、終わりの下限が始めの値。何も入れなければ 9999-12-31 まで', async ({ page }) => {
      await open(page);
      await expect(sentFromBox(page)).toHaveAttribute('max', '9999-12-31');
      await expect(sentToBox(page)).toHaveAttribute('max', '9999-12-31');
      await sentFromBox(page).fill('2026-11-01');
      await expect(sentToBox(page)).toHaveAttribute('min', '2026-11-01');
      await sentToBox(page).fill('2026-11-30');
      await expect(sentFromBox(page)).toHaveAttribute('max', '2026-11-30');
    });

    test('宛先の氏名は100文字まで。101文字目は入らず、100文字は条件にできる', async ({ page }) => {
      const mock = await open(page);
      await nameBox(page).pressSequentially('あ'.repeat(101));
      await expect(nameBox(page)).toHaveValue('あ'.repeat(100));
      await button(page, '検索').click();
      await expectLastQuery(mock, { recipientName: 'あ'.repeat(100) });
    });

    // 6章：URL の決まった値でない条件は、その条件だけ最初の値にして、URL からも消す
    const BAD_URLS: [string, string, Record<string, string>][] = [
      ['結果が決まった値でない', 'result=X&recipientName=山田', { recipientName: '山田' }],
      ['page が 0', 'page=0&result=FAILURE', { result: 'FAILURE' }],
      ['page が10桁', 'page=1234567890&result=FAILURE', { result: 'FAILURE' }],
      ['ない日付', 'sentFrom=2026-13-40&sentTo=2026-11-30', { sentTo: '2026-11-30' }],
      ['日付の形でない', 'sentTo=2026/11/30&result=SUCCESS', { result: 'SUCCESS' }],
      ['氏名が101文字', `recipientName=${'a'.repeat(101)}&result=SUCCESS`, { result: 'SUCCESS' }],
      ['始めが終わりより後ろ（終わりを消す）', 'sentFrom=2026-11-30&sentTo=2026-11-01', { sentFrom: '2026-11-30' }],
    ];
    for (const [name, query, expected] of BAD_URLS) {
      test(`URL の${name}：直して読み、400 にならないようにする`, async ({ page }) => {
        await loginAs(page, 'soumu');
        const mock = await mockApis(page);
        await page.goto(`/reminders?${query}`);
        await expectSearch(page, expected);
        await expect(count(page)).toBeVisible();
        await expect.poll(() => mock.listQueries.length).toBeGreaterThan(0);
        for (const sent of mock.listQueries) {
          expect(sent).toEqual(expected);
        }
        await page.goBack();
        await expect(page).toHaveURL('/equipment');
      });
    }
  });

  test.describe('権限・メニュー（1章、6章、8章）', () => {
    test('総務のメニューは「最終確認日の一括更新」「催促履歴」「種別管理」の順。押すと、条件なしで開く', async ({ page }) => {
      await loginAs(page, 'soumu');
      await mockApis(page);
      const links = page.getByTestId('header-menu').getByRole('link');
      await expect(links.filter({ hasText: '催促履歴' })).toBeVisible();
      const names = await links.allInnerTexts();
      const at = names.indexOf('催促履歴');
      expect(names[at - 1]).toBe('最終確認日の一括更新');
      expect(names[at + 1]).toBe('種別管理');
      await links.filter({ hasText: '催促履歴' }).click();
      await expect(page).toHaveURL('/reminders');
      await expect(heading(page)).toHaveText('催促履歴');
    });

    test('一般社員には、メニューに出ない', async ({ page }) => {
      await loginAs(page, 'ippan');
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '自分の備品' })).toBeVisible();
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '催促履歴' })).toHaveCount(0);
    });

    test('一般社員がアドレスで開くと、権限がないエラー画面。E-03・E-04 は呼ばない', async ({ page }) => {
      await loginAs(page, 'ippan');
      const mock = await mockApis(page);
      await page.goto('/reminders');
      await expect(errorPage(page)).toHaveText(MSG.forbiddenPage);
      await expect(errorPage(page)).toHaveAttribute('data-kind', 'forbidden');
      await expect(heading(page)).toHaveCount(0);
      expect(mock.latestCalls).toBe(0);
      expect(mock.listQueries).toEqual([]);
    });
  });

  test.describe('読み込みに失敗したとき（6章、9.2）', () => {
    const FAILURES: [string, Reply, string, 'forbidden' | 'systemError'][] = [
      ['400', { status: 400, message: '入力内容に誤りがあります。' }, MSG.system, 'systemError'],
      ['403', { status: 403, message: 'この操作を行う権限がありません。' }, MSG.forbiddenPage, 'forbidden'],
      ['500', { status: 500, message: MSG.system }, MSG.system, 'systemError'],
      ['つながらない', 'disconnected', MSG.system, 'systemError'],
    ];
    for (const api of ['latestError', 'listError'] as const) {
      const apiName = api === 'latestError' ? 'E-03' : 'E-04';
      for (const [name, reply, text, kind] of FAILURES) {
        test(`${apiName} が${name}：S-19`, async ({ page }) => {
          await loginAs(page, 'soumu');
          await mockApis(page, { [api]: reply });
          await page.goto('/reminders');
          await expect(errorPage(page)).toHaveText(text);
          await expect(errorPage(page)).toHaveAttribute('data-kind', kind);
        });
      }

      test(`${apiName} が 401（ログインが切れた）：ログイン画面に移る`, async ({ page }) => {
        await loginAs(page, 'soumu');
        await mockApis(page, { [api]: { status: 401, message: 'ログインしてください。' } });
        await page.goto('/reminders');
        await expect(page).toHaveURL(/\/login/);
      });
    }

    test('探す条件を変えたあとの読み込みの失敗も、S-19', async ({ page }) => {
      const mock = await open(page);
      mock.listError = { status: 500, message: MSG.system };
      await nameBox(page).fill('山田');
      await button(page, '検索').click();
      await expect(errorPage(page)).toHaveText(MSG.system);
    });
  });
});

// =====================================================================================
// 画面の大きさ（スマートフォンと PC の両方）：見え方のテスト（詳細設計 2.3）
// =====================================================================================
test.describe('S-12 催促履歴：画面の大きさ（スマートフォンと PC）', () => {
  const isMobile = () => test.info().project.name === 'smartphone';
  /** 長い値を入れた記録（横にスクロールしなくても使えるかを見る） */
  const longItems: Item[] = [
    {
      ...failedItem,
      recipientName: '長い名前'.repeat(15),
      managementNos: Array.from({ length: 30 }, (_, i) => `A${String(i).padStart(3, '0')}`),
    },
    succeededItem,
  ];
  const noOverflow = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  test('画面全体は横にスクロールしない。広い表は、表だけを横にスクロールする。カードにしない', async ({ page }) => {
    await open(page, { latest: latestRun({ finishedAt: null }), items: longItems });
    await noOverflow(page);
    await expect(page.getByRole('columnheader')).toHaveCount(5);
    const container = table(page).locator('xpath=..');
    expect(await container.evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
    if (isMobile()) {
      const widths = await container.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      expect(widths.scroll).toBeGreaterThan(widths.client);
    }
  });

  test('期間の誤りの文が出ていても、画面全体は横にスクロールしない', async ({ page }) => {
    await open(page);
    await sentFromBox(page).fill('2026-11-30');
    await sentToBox(page).fill('2026-11-01');
    await button(page, '検索').click();
    await expect(page.getByText(MSG.sentRange)).toBeVisible();
    await noOverflow(page);
  });

  test('探す条件は、スマートフォンでは縦に並べて横いっぱい、PC では横に並べる', async ({ page }) => {
    await open(page);
    // 入力欄の見えている枠で比べる
    const resultField = (await resultBox(page).locator('xpath=..').boundingBox())!;
    const nameField = (await nameBox(page).locator('xpath=..').boundingBox())!;
    const fromField = (await sentFromBox(page).locator('xpath=..').boundingBox())!;
    const toField = (await sentToBox(page).locator('xpath=..').boundingBox())!;
    const viewport = page.viewportSize()!;
    if (isMobile()) {
      // 日付の2欄は、1行で横いっぱい
      expect(Math.abs(toField.y - fromField.y)).toBeLessThan(2);
      expect(toField.x + toField.width - fromField.x).toBeGreaterThan(viewport.width * 0.8);
      expect(resultField.y).toBeGreaterThan(fromField.y + fromField.height);
      expect(nameField.y).toBeGreaterThan(resultField.y + resultField.height);
      expect(resultField.width).toBeGreaterThan(viewport.width * 0.8);
      expect(nameField.width).toBeGreaterThan(viewport.width * 0.8);
    } else {
      expect(Math.abs(toField.y - fromField.y)).toBeLessThan(2);
      expect(Math.abs(resultField.y - fromField.y)).toBeLessThan(2);
      expect(Math.abs(nameField.y - fromField.y)).toBeLessThan(2);
    }
  });

  test('直近の結果は、PC では1行、スマートフォンでは折り返す', async ({ page }) => {
    await open(page);
    const lines = await latestLine(page).evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    if (isMobile()) {
      expect(lines).toBeGreaterThan(1);
    } else {
      expect(lines).toBe(1);
    }
  });

  test('「検索」「条件をクリア」の高さは 44px 以上', async ({ page }) => {
    await open(page);
    for (const name of ['検索', '条件をクリア']) {
      expect((await button(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
