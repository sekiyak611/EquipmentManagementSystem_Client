// S-09 備品登録・編集の画面のテスト（画面設計 12章、詳細設計 equipment/management/S-09_備品登録・編集.md、テスト方針 5章）。
// S-09 は PC だけの画面（画面一覧 7章）なので、PC の大きさだけで動かす（common.md 11.7）。
// 期待する結果は、実装ではなく、画面設計 12章と S-09 の詳細設計（3章の項目、4章の入力チェック、5章の操作、6章の状態、7章の送る値、9章のメッセージ）から決めた。
//
// 本物の Server と本物のログインで確かめるもの：権限（総務は開ける、一般社員は S-19）、種別の選択肢と頭文字（K-01。最初のデータの種別）。
// 備品の API（C-02・C-03・C-04）は、page.route で差し替える（S-07 のテストと同じ考え方）。
// 理由：備品を消す API がなく、本物の C-03 で作った備品は、テストのあとも残る。残ると、種別管理（S-13）のテストの「使っている備品の数は 0」が崩れる。
// また、貸出中の備品・種別が消された備品・ほかの人が先に保存した（409）などの状態は、本物の Server では作りにくい。
// 画面から API への送り方（送る値）は、差し替えた API が受け取った値で確かめる。
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

// ---- 画面設計 12章・メッセージ一覧 3章の文（一字も変えずに写したもの） ----
const MSG = {
  noManagementNo: '管理番号を入力してください',
  managementNoTooLong: '管理番号は30文字以内で入力してください',
  duplicated: 'この管理番号はすでに使われています',
  noCategory: '種別を選んでください',
  makerTooLong: 'メーカーは50文字以内で入力してください',
  modelTooLong: 'モデルは100文字以内で入力してください',
  serialNoTooLong: 'シリアルNoは100文字以内で入力してください',
  sizeTooLong: 'サイズは20文字以内で入力してください',
  resolutionTooLong: '解像度は20文字以内で入力してください',
  noteTooLong: '備考は500文字以内で入力してください',
  purchasedOnFuture: '購入日は今日以前の日付を入力してください',
  warrantyBeforePurchase: '保証期日は購入日以降の日付を入力してください',
  lentCannotDispose: '貸出中の備品は廃棄にできません。先に返却を登録してください',
  noDisposedOn: '廃棄日を入力してください',
  disposedOnFuture: '廃棄日は今日以前の日付を入力してください',
  disposedBeforePurchase: '廃棄日は購入日以降の日付を入力してください',
  cancelConfirm: '入力した内容は保存されません。よろしいですか？',
  conflict: 'ほかの人が先にこの備品を更新しました。画面を開き直して、最新の内容を確かめてください。',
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

/** 最初のデータの種別（Server の V2。K-01 が返す順） */
const SEED = [
  { name: 'PC', initial: 'A' },
  { name: 'ヘッドセット', initial: 'B' },
  { name: 'マウス', initial: 'C' },
  { name: 'カメラ', initial: 'D' },
  { name: 'モニター', initial: 'E' },
  { name: 'アダプタ', initial: 'F' },
];

type Reply = { status: number; message: string; errors?: { field: string; message: string }[] };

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
  status: 'MANAGED' | 'DISPOSED' | 'MISSING';
  disposedOn: string | null;
  lastConfirmedOn: string | null;
  confirmedThisMonth: boolean;
  note: string | null;
  loanStatus: 'IN_STOCK' | 'LENT';
  borrowerName: string | null;
  version: number;
};

function detail(overrides: Partial<Detail> = {}): Detail {
  return {
    id: 101,
    managementNo: 'A001',
    categoryId: 1,
    categoryName: 'PC',
    maker: 'Lenovo',
    model: 'ThinkPad X1',
    serialNo: 'SN-0001',
    size: '14インチ',
    resolution: '1920×1080',
    heightAdjustable: true,
    pivot: false,
    purchasedOn: '2025-04-01',
    warrantyUntil: '2028-03-31',
    warrantyExpired: false,
    status: 'MANAGED',
    disposedOn: null,
    lastConfirmedOn: '2026-11-29',
    confirmedThisMonth: false,
    note: '1階の棚',
    loanStatus: 'IN_STOCK',
    borrowerName: null,
    version: 3,
    ...overrides,
  };
}

type Mock = {
  /** 編集する備品（C-02 の返事。PUT のあとの値ではない） */
  detail: Detail;
  /** C-02 を呼んだ回数 */
  getCount: number;
  /** C-03 に送られた本文 */
  postBodies: Record<string, unknown>[];
  /** C-04 に送られた id と本文 */
  putBodies: { id: number; body: Record<string, unknown> }[];
  /** 入れると、C-02 はこの返事を返す */
  getReply: Reply | null;
  /** 入れると、C-03・C-04 はこの返事を返す */
  saveReply: Reply | null;
  /** 入れると、C-03・C-04 の成功の返事の id・managementNo を、この値にする（画面が、返事の値を使うことを確かめるため） */
  returned: { id?: number; managementNo?: string };
  /** 入れると、その Promise が終わるまで C-03・C-04 の返事を出さない */
  saveGate: Promise<void> | null;
  /** true なら、C-03・C-04 がつながらない */
  networkDown: boolean;
  /** 本物の Server に届いた K-01 の回数（権限がない人の画面で、呼ばないことを確かめる） */
  categoryCalls: number;
};

const ok = (data: unknown, status = 200) => ({ status, message: '', data, errors: null });
const fail = (reply: Reply) => ({ status: reply.status, message: reply.message, data: null, errors: reply.errors ?? null });

/** テストが返事を出す時を決めるための、手で開ける門 */
function gate(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** 備品の API（C-02・C-03・C-04）を差し替える。K-01 は本物の Server に回す（呼んだ回数だけ数える） */
async function mockApis(page: Page, base: Detail = detail()): Promise<Mock> {
  const mock: Mock = {
    detail: base,
    getCount: 0,
    postBodies: [],
    putBodies: [],
    getReply: null,
    saveReply: null,
    returned: {},
    saveGate: null,
    networkDown: false,
    categoryCalls: 0,
  };
  await page.route('**/api/categories', async (route) => {
    mock.categoryCalls += 1;
    await route.continue();
  });
  // C-02（GET）・C-04（PUT）：/api/equipment/{id}
  await page.route(/\/api\/equipment\/\d+$/, async (route) => {
    const method = route.request().method();
    const id = Number(new URL(route.request().url()).pathname.split('/').pop());
    if (method === 'GET') {
      mock.getCount += 1;
      await respond(route, mock.getReply, mock.detail);
      return;
    }
    if (method === 'PUT') {
      mock.putBodies.push({ id, body: route.request().postDataJSON() as Record<string, unknown> });
      if (mock.networkDown) {
        await route.abort('failed');
        return;
      }
      await mock.saveGate;
      await respond(route, mock.saveReply, summary(mock.returned.managementNo ?? mock.detail.managementNo, mock.returned.id ?? id));
      return;
    }
    await route.fulfill({ status: 405, body: '' });
  });
  // C-03（POST）：/api/equipment（C-01 の GET は、?…が付くので、ここには来ない）
  await page.route(/\/api\/equipment$/, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    mock.postBodies.push(body);
    if (mock.networkDown) {
      await route.abort('failed');
      return;
    }
    await mock.saveGate;
    await respond(route, mock.saveReply, summary(mock.returned.managementNo ?? String(body.managementNo), mock.returned.id ?? 777), 201);
  });
  return mock;
}

function respond(route: Route, reply: Reply | null, data: unknown, successStatus = 200) {
  return route.fulfill({
    status: reply ? reply.status : successStatus,
    contentType: 'application/json',
    body: JSON.stringify(reply ? fail(reply) : ok(data, successStatus)),
  });
}

/** C-03・C-04 が返す、備品1件（C-01 の1件と同じ形） */
function summary(managementNo: string, id: number) {
  return {
    id,
    managementNo,
    categoryName: 'PC',
    maker: null,
    model: null,
    status: 'MANAGED',
    loanStatus: 'IN_STOCK',
    borrowerName: null,
    lastConfirmedOn: null,
    confirmedThisMonth: false,
  };
}

/** 日本時間の今日から plusDays 日あとの日付（「2026-12-14」の形） */
function japanDate(plusDays = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + plusDays * 24 * 60 * 60 * 1000));
}

// ---- 画面の部品 ----
// 必須の印（廃棄日は、管理状態が廃棄のときだけ付く）が付いていても付いていなくても、名前で探す
const field = (page: Page, label: string) => page.getByLabel(new RegExp(`^${label}\\s*\\*?$`));
/** 「管理番号 *」のように、必須の印が付く欄は、印を含めて探す */
const requiredField = (page: Page, label: string) => page.getByLabel(`${label} *`, { exact: true });
const submitButton = (page: Page, name: '登録する' | '保存する') => page.getByRole('button', { name, exact: true });
const cancelButton = (page: Page) => page.getByRole('button', { name: 'キャンセル', exact: true });
const bar = (page: Page) => page.getByTestId('message-bar');

/** 種別などの選択欄を開いて、選択肢を選ぶ */
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: new RegExp(`^${label}`) }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** 選択欄に出ている文字 */
function selectText(page: Page, label: string): Locator {
  return page.getByRole('combobox', { name: new RegExp(`^${label}`) });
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

/** 総務としてログインし、備品の API を差し替えて、登録の画面を開く */
async function openNew(page: Page, base: Detail = detail()): Promise<Mock> {
  await loginAs(page, 'soumu');
  const mock = await mockApis(page, base);
  await page.goto('/equipment/new');
  await expect(requiredField(page, '管理番号')).toBeVisible();
  return mock;
}

/** 総務としてログインし、備品の API を差し替えて、編集の画面を開く */
async function openEdit(page: Page, base: Detail = detail(), id = base.id): Promise<Mock> {
  await loginAs(page, 'soumu');
  const mock = await mockApis(page, base);
  await page.goto(`/equipment/${id}/edit`);
  await expect(page.getByTestId('management-no-view')).toBeVisible();
  return mock;
}

test.describe('S-09 備品登録・編集（PC）', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'PCだけの画面（画面一覧 7章）');
  });

  test.describe('登録：画面の表示', () => {
    test('見出しと、すべての項目・ボタンが出る。管理状態は「管理中」の表示のみ、最終確認日は「―」、廃棄日の欄はない', async ({ page }) => {
      const mock = await openNew(page);
      await expect(page.getByRole('heading', { name: '備品登録・編集' })).toBeVisible();
      await expect(requiredField(page, '管理番号')).toHaveValue('');
      await expect(selectText(page, '種別')).toHaveText('選んでください');
      for (const label of ['メーカー', 'モデル', 'シリアルNo', 'サイズ', '解像度', '購入日', '保証期日', '備考']) {
        await expect(field(page, label)).toHaveValue('');
      }
      await expect(selectText(page, '昇降')).toHaveText('未設定');
      await expect(selectText(page, 'ピボット')).toHaveText('未設定');
      await expect(page.getByTestId('status-view')).toHaveText('管理中');
      await expect(page.getByTestId('last-confirmed-on')).toHaveText('―');
      await expect(page.getByLabel('廃棄日')).toHaveCount(0);
      await expect(page.getByTestId('management-no-view')).toHaveCount(0);
      await expect(submitButton(page, '登録する')).toBeVisible();
      await expect(submitButton(page, '保存する')).toHaveCount(0);
      await expect(cancelButton(page)).toBeVisible();
      // 編集する備品は読まない
      expect(mock.getCount).toBe(0);
    });

    test('入力のヒント：サイズは「24インチ」、解像度は「1920×1080」', async ({ page }) => {
      await openNew(page);
      await expect(field(page, 'サイズ')).toHaveAttribute('placeholder', '24インチ');
      await expect(field(page, '解像度')).toHaveAttribute('placeholder', '1920×1080');
    });

    test('種別の選択肢は、本物の K-01 の種別（最初のデータの6種類）。先頭に「選んでください」', async ({ page }) => {
      await openNew(page);
      await selectText(page, '種別').click();
      const options = page.getByRole('option');
      await expect(options).toHaveText(['選んでください', ...SEED.map((s) => s.name)]);
    });

    test('昇降・ピボットの選択肢は、未設定・あり・なし。管理状態は選択欄にならない', async ({ page }) => {
      await openNew(page);
      await selectText(page, '昇降').click();
      await expect(page.getByRole('option')).toHaveText(['未設定', 'あり', 'なし']);
      await page.keyboard.press('Escape');
      await selectText(page, 'ピボット').click();
      await expect(page.getByRole('option')).toHaveText(['未設定', 'あり', 'なし']);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('combobox', { name: /^管理状態/ })).toHaveCount(0);
    });

    test('日付の欄は、日付を選ぶ欄で、年は4桁（max は 9999-12-31）', async ({ page }) => {
      await openNew(page);
      for (const label of ['購入日', '保証期日']) {
        await expect(field(page, label)).toHaveAttribute('type', 'date');
        await expect(field(page, label)).toHaveAttribute('max', '9999-12-31');
      }
    });

    test('備考は複数行の欄', async ({ page }) => {
      await openNew(page);
      const note = field(page, '備考');
      expect(await note.evaluate((el) => el.tagName)).toBe('TEXTAREA');
      // 3行ぶんの高さ（1行の欄は 23px ほど。3行なら 69px）
      expect((await note.boundingBox())!.height).toBeGreaterThan(60);
    });
  });

  test.describe('登録：種別の自動選択', () => {
    test('管理番号の頭文字（小文字でも）と同じ頭文字の種別が、入力のたびに自動で選ばれる', async ({ page }) => {
      await openNew(page);
      const managementNo = requiredField(page, '管理番号');
      await managementNo.fill('a001');
      await expect(selectText(page, '種別')).toHaveText('PC');
      await managementNo.fill('E-12');
      await expect(selectText(page, '種別')).toHaveText('モニター');
      // 前後の空白は取って比べる
      await managementNo.fill('  c5');
      await expect(selectText(page, '種別')).toHaveText('マウス');
    });

    test('合う種別がないとき・管理番号を空にしたときは、いまの種別のまま変えない', async ({ page }) => {
      await openNew(page);
      const managementNo = requiredField(page, '管理番号');
      await managementNo.fill('Z001');
      await expect(selectText(page, '種別')).toHaveText('選んでください');
      await managementNo.fill('B01');
      await expect(selectText(page, '種別')).toHaveText('ヘッドセット');
      await managementNo.fill('Z01');
      await expect(selectText(page, '種別')).toHaveText('ヘッドセット');
      await managementNo.fill('');
      await expect(selectText(page, '種別')).toHaveText('ヘッドセット');
    });

    test('人が種別を手で選んだあとは、管理番号を直しても自動で選び直さない', async ({ page }) => {
      await openNew(page);
      const managementNo = requiredField(page, '管理番号');
      await managementNo.fill('A001');
      await expect(selectText(page, '種別')).toHaveText('PC');
      await choose(page, '種別', 'カメラ');
      await managementNo.fill('E002');
      await expect(selectText(page, '種別')).toHaveText('カメラ');
    });
  });

  test.describe('登録：入力チェック（「登録する」を押したとき）', () => {
    test('何も入れずに押すと、管理番号と種別の誤りが欄の下に出て、API は呼ばない', async ({ page }) => {
      const mock = await openNew(page);
      await submitButton(page, '登録する').click();
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription(MSG.noManagementNo);
      await expect(page.getByText(MSG.noCategory)).toBeVisible();
      expect(mock.postBodies).toEqual([]);
      await expect(page).toHaveURL('/equipment/new');
    });

    test('入力している間は、誤りを出さない（押したときだけ確かめる）', async ({ page }) => {
      await openNew(page);
      await requiredField(page, '管理番号').fill('x'.repeat(31));
      await field(page, 'メーカー').fill('y'.repeat(51));
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription('');
      await expect(field(page, 'メーカー')).toHaveAccessibleDescription('');
    });

    test('管理番号が空白だけでも「入力してください」。前後の空白を取って数える', async ({ page }) => {
      const mock = await openNew(page);
      await choose(page, '種別', 'PC');
      await requiredField(page, '管理番号').fill('   ');
      await submitButton(page, '登録する').click();
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription(MSG.noManagementNo);
      // 30文字＋前後の空白は通る（空白は数えない）
      await requiredField(page, '管理番号').fill(`  ${'A'.repeat(30)}  `);
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies[0].managementNo).toBe('A'.repeat(30));
    });

    test('文字数の上限ちょうどは通り、送られる', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A'.repeat(30));
      await field(page, 'メーカー').fill('m'.repeat(50));
      await field(page, 'モデル').fill('n'.repeat(100));
      await field(page, 'シリアルNo').fill('s'.repeat(100));
      await field(page, 'サイズ').fill('z'.repeat(20));
      await field(page, '解像度').fill('r'.repeat(20));
      await field(page, '備考').fill('b'.repeat(500));
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies).toHaveLength(1);
      expect(mock.postBodies[0]).toMatchObject({
        managementNo: 'A'.repeat(30),
        maker: 'm'.repeat(50),
        model: 'n'.repeat(100),
        serialNo: 's'.repeat(100),
        size: 'z'.repeat(20),
        resolution: 'r'.repeat(20),
        note: 'b'.repeat(500),
      });
    });

    test('文字数が上限より1つ多いと、その欄の下に画面設計の文が出て、API は呼ばない。誤りのある欄はまとめてすべて出る', async ({ page }) => {
      const mock = await openNew(page);
      // 頭文字が A だと種別が自動で選ばれるので、合う種別のない Z にする（種別の誤りも、まとめて出ることを確かめるため）
      await requiredField(page, '管理番号').fill('Z'.repeat(31));
      await field(page, 'メーカー').fill('m'.repeat(51));
      await field(page, 'モデル').fill('n'.repeat(101));
      await field(page, 'シリアルNo').fill('s'.repeat(101));
      await field(page, 'サイズ').fill('z'.repeat(21));
      await field(page, '解像度').fill('r'.repeat(21));
      await field(page, '備考').fill('b'.repeat(501));
      await submitButton(page, '登録する').click();
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription(MSG.managementNoTooLong);
      await expect(field(page, 'メーカー')).toHaveAccessibleDescription(MSG.makerTooLong);
      await expect(field(page, 'モデル')).toHaveAccessibleDescription(MSG.modelTooLong);
      await expect(field(page, 'シリアルNo')).toHaveAccessibleDescription(MSG.serialNoTooLong);
      await expect(field(page, 'サイズ')).toHaveAccessibleDescription(MSG.sizeTooLong);
      await expect(field(page, '解像度')).toHaveAccessibleDescription(MSG.resolutionTooLong);
      await expect(field(page, '備考')).toHaveAccessibleDescription(MSG.noteTooLong);
      await expect(page.getByText(MSG.noCategory)).toBeVisible();
      expect(mock.postBodies).toEqual([]);
    });

    test('誤りが出ている欄を直すと、その欄の誤りの文は消える（ほかの欄の文は残る）', async ({ page }) => {
      await openNew(page);
      await submitButton(page, '登録する').click();
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription(MSG.noManagementNo);
      await requiredField(page, '管理番号').fill('B001');
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription('');
      // 管理番号を入れると、種別が自動で選ばれる。種別の誤りの文も消える
      await expect(selectText(page, '種別')).toHaveText('ヘッドセット');
      await expect(page.getByText(MSG.noCategory)).toHaveCount(0);
    });

    test('購入日：今日は通り、明日以降は「今日以前」の誤り。日付を消すと、誤りなしで送れる', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      await field(page, '購入日').fill(japanDate(1));
      await submitButton(page, '登録する').click();
      await expect(field(page, '購入日')).toHaveAccessibleDescription(MSG.purchasedOnFuture);
      expect(mock.postBodies).toEqual([]);
      await field(page, '購入日').fill(japanDate(0));
      await expect(field(page, '購入日')).toHaveAccessibleDescription('');
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies[0].purchasedOn).toBe(japanDate(0));
    });

    test('保証期日：購入日と同じ日は通り、前の日は「購入日以降」の誤り。購入日が空なら比べない', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      await field(page, '購入日').fill('2025-04-01');
      await field(page, '保証期日').fill('2025-03-31');
      await submitButton(page, '登録する').click();
      await expect(field(page, '保証期日')).toHaveAccessibleDescription(MSG.warrantyBeforePurchase);
      expect(mock.postBodies).toEqual([]);
      await field(page, '保証期日').fill('2025-04-01');
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies[0]).toMatchObject({ purchasedOn: '2025-04-01', warrantyUntil: '2025-04-01' });
    });

    test('保証期日だけ入れた（購入日が空）ときは、比べずに送る', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      await field(page, '保証期日').fill('2000-01-01');
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies[0]).toMatchObject({ purchasedOn: null, warrantyUntil: '2000-01-01' });
    });

    test('購入日が今日より後でも、保証期日が購入日より前なら、両方の誤りを出す（まとめて出す）', async ({ page }) => {
      await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      await field(page, '購入日').fill(japanDate(10));
      await field(page, '保証期日').fill(japanDate(5));
      await submitButton(page, '登録する').click();
      await expect(field(page, '購入日')).toHaveAccessibleDescription(MSG.purchasedOnFuture);
      await expect(field(page, '保証期日')).toHaveAccessibleDescription(MSG.warrantyBeforePurchase);
    });

    test('日付を途中までしか入れていない（日付として読めない）：その欄の誤りの文が出て、送らない。入れ切ると消える', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      const purchasedOn = field(page, '購入日');
      // 日付欄の最初の区切り（月）だけを入れる。年と日は空のまま
      await purchasedOn.focus();
      await page.keyboard.type('12');
      await expect(purchasedOn).toHaveValue('');
      expect(await purchasedOn.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true);
      await submitButton(page, '登録する').click();
      await expect(purchasedOn).toHaveAccessibleDescription(MSG.purchasedOnFuture);
      expect(mock.postBodies).toEqual([]);
      // 入れ切ると、誤りの文は消える
      await purchasedOn.fill('2025-04-01');
      await expect(purchasedOn).toHaveAccessibleDescription('');
    });

    test('保証期日を途中までしか入れていないときも、その欄の誤りの文が出て、送らない', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      const warranty = field(page, '保証期日');
      await warranty.focus();
      await page.keyboard.type('12');
      await submitButton(page, '登録する').click();
      await expect(warranty).toHaveAccessibleDescription(MSG.warrantyBeforePurchase);
      expect(mock.postBodies).toEqual([]);
    });

    test('年が5桁の日付：購入日の誤りの文が出て、送らない（Chrome の日付欄は、5桁の年も受け取るため）', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A100');
      const purchasedOn = field(page, '購入日');
      // fill は「年は4桁」の形でないと受け付けないので、日付欄の値を直接入れて、入力のイベントを起こす
      await purchasedOn.evaluate((el: HTMLInputElement) => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        set.call(el, '12345-01-01');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await expect(purchasedOn).toHaveValue('12345-01-01');
      await submitButton(page, '登録する').click();
      await expect(purchasedOn).toHaveAccessibleDescription(MSG.purchasedOnFuture);
      expect(mock.postBodies).toEqual([]);
    });
  });

  test.describe('登録：送る値と成功のあと', () => {
    test('すべて入れて押すと、C-03 に画面設計どおりの値が送られ、緑の帯が出て、S-08 のアドレスに移る（帯の管理番号と id は、C-03 が返した値）', async ({ page }) => {
      const mock = await openNew(page);
      mock.returned = { id: 888, managementNo: 'RET-1' };
      await requiredField(page, '管理番号').fill('  M0001  ');
      await choose(page, '種別', 'モニター');
      await field(page, 'メーカー').fill(' Dell ');
      await field(page, 'モデル').fill('U2723QE');
      await field(page, 'シリアルNo').fill('SN-99');
      await field(page, 'サイズ').fill('27インチ');
      await field(page, '解像度').fill('3840×2160');
      await choose(page, '昇降', 'あり');
      await choose(page, 'ピボット', 'なし');
      await field(page, '購入日').fill('2025-04-01');
      await field(page, '保証期日').fill('2028-03-31');
      await field(page, '備考').fill('  新品  ');
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/888');
      await expect(bar(page)).toHaveText('登録しました（RET-1）');
      await expect(bar(page)).toHaveAttribute('role', 'status');
      expect(mock.postBodies).toEqual([
        {
          managementNo: 'M0001',
          categoryId: 5,
          maker: 'Dell',
          model: 'U2723QE',
          serialNo: 'SN-99',
          size: '27インチ',
          resolution: '3840×2160',
          heightAdjustable: true,
          pivot: false,
          purchasedOn: '2025-04-01',
          warrantyUntil: '2028-03-31',
          note: '新品',
        },
      ]);
    });

    test('管理番号と種別だけ入れた：空の項目は null で送る（昇降・ピボットは未設定＝null）。管理状態・最終確認日・廃棄日は送らない', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('A002');
      await field(page, 'メーカー').fill('   ');
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies).toEqual([
        {
          managementNo: 'A002',
          categoryId: 1,
          maker: null,
          model: null,
          serialNo: null,
          size: null,
          resolution: null,
          heightAdjustable: null,
          pivot: null,
          purchasedOn: null,
          warrantyUntil: null,
          note: null,
        },
      ]);
      const keys = Object.keys(mock.postBodies[0]);
      for (const unused of ['status', 'lastConfirmedOn', 'disposedOn', 'version']) {
        expect(keys).not.toContain(unused);
      }
    });

    test('Enter キー（入力欄の中）でも、「登録する」を押したのと同じに送れる', async ({ page }) => {
      const mock = await openNew(page);
      await requiredField(page, '管理番号').fill('B003');
      await field(page, 'メーカー').press('Enter');
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies).toHaveLength(1);
    });
  });

  test.describe('登録：操作できなかったとき（C-03）', () => {
    test('400（管理番号の重なり）：管理番号の欄の下にサーバーの文が出て、画面は開いたまま。入力は残る。直すと文が消える', async ({ page }) => {
      const mock = await openNew(page);
      mock.saveReply = { status: 400, message: '入力内容に誤りがあります。', errors: [{ field: 'managementNo', message: MSG.duplicated }] };
      await requiredField(page, '管理番号').fill('A001');
      await field(page, 'メーカー').fill('Dell');
      await submitButton(page, '登録する').click();
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription(MSG.duplicated);
      await expect(page).toHaveURL('/equipment/new');
      await expect(bar(page)).toHaveCount(0);
      await expect(field(page, 'メーカー')).toHaveValue('Dell');
      await expect(selectText(page, '種別')).toHaveText('PC');
      await requiredField(page, '管理番号').fill('A002');
      await expect(requiredField(page, '管理番号')).toHaveAccessibleDescription('');
      // 押し直せる（もう一度送られる）
      mock.saveReply = null;
      await submitButton(page, '登録する').click();
      await expect(page).toHaveURL('/equipment/777');
      expect(mock.postBodies).toHaveLength(2);
    });

    test('400（サーバーが、画面と違う数え方で文字数の誤りと答えた）：その欄の下にサーバーの文が出る', async ({ page }) => {
      const mock = await openNew(page);
      mock.saveReply = { status: 400, message: '入力内容に誤りがあります。', errors: [{ field: 'maker', message: MSG.makerTooLong }] };
      await requiredField(page, '管理番号').fill('A001');
      await submitButton(page, '登録する').click();
      await expect(field(page, 'メーカー')).toHaveAccessibleDescription(MSG.makerTooLong);
      await expect(page).toHaveURL('/equipment/new');
    });

    test('400（欄の名前がない）：赤の帯にサーバーの文が出る', async ({ page }) => {
      const mock = await openNew(page);
      mock.saveReply = { status: 400, message: '入力内容に誤りがあります。' };
      await requiredField(page, '管理番号').fill('A001');
      await submitButton(page, '登録する').click();
      await expect(bar(page)).toHaveText('入力内容に誤りがあります。');
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(page).toHaveURL('/equipment/new');
    });

    for (const reply of [
      { status: 403, message: MSG.forbidden },
      { status: 503, message: MSG.busy },
      { status: 500, message: MSG.system },
    ]) {
      test(`${reply.status}：赤の帯にサーバーの文が出る。画面は開いたまま、入力は残る。次に押すと前の帯は消える`, async ({ page }) => {
        const mock = await openNew(page);
        mock.saveReply = reply;
        await requiredField(page, '管理番号').fill('A001');
        await field(page, 'メーカー').fill('Dell');
        await submitButton(page, '登録する').click();
        await expect(bar(page)).toHaveText(reply.message);
        await expect(bar(page)).toHaveAttribute('role', 'alert');
        await expect(page).toHaveURL('/equipment/new');
        await expect(requiredField(page, '管理番号')).toHaveValue('A001');
        await expect(field(page, 'メーカー')).toHaveValue('Dell');
        // 押し直すと、先に前の帯を消す（今度は成功）
        mock.saveReply = null;
        await submitButton(page, '登録する').click();
        await expect(page).toHaveURL('/equipment/777');
        await expect(bar(page)).toHaveText('登録しました（A001）');
      });
    }

    test('つながらない：システムの不具合の文が赤の帯に出る。入力は残る', async ({ page }) => {
      const mock = await openNew(page);
      mock.networkDown = true;
      await requiredField(page, '管理番号').fill('A001');
      await submitButton(page, '登録する').click();
      await expect(bar(page)).toHaveText(MSG.system);
      await expect(page).toHaveURL('/equipment/new');
      await expect(requiredField(page, '管理番号')).toHaveValue('A001');
    });

    test('二重押し：送っている間は「登録する」も「キャンセル」も押せず、押し直しても1回しか送らない。終わると戻る', async ({ page }) => {
      const mock = await openNew(page);
      const g = gate();
      mock.saveGate = g.promise;
      mock.saveReply = { status: 500, message: MSG.system };
      await requiredField(page, '管理番号').fill('A001');
      await submitButton(page, '登録する').click();
      await expect(submitButton(page, '登録する')).toBeDisabled();
      await expect(cancelButton(page)).toBeDisabled();
      await submitButton(page, '登録する').click({ force: true });
      await field(page, 'メーカー').press('Enter');
      expect(mock.postBodies).toHaveLength(1);
      g.release();
      await expect(bar(page)).toHaveText(MSG.system);
      await expect(submitButton(page, '登録する')).toBeEnabled();
      await expect(cancelButton(page)).toBeEnabled();
      expect(mock.postBodies).toHaveLength(1);
    });
  });

  test.describe('キャンセル', () => {
    test('S-07 から開いて、入力を変えていなければ、確認なしで S-07 に戻る', async ({ page }) => {
      await loginAs(page, 'soumu');
      await mockApis(page);
      await page.getByRole('button', { name: '＋ 新規登録' }).click();
      await expect(page).toHaveURL('/equipment/new');
      await expect(requiredField(page, '管理番号')).toBeVisible();
      await cancelButton(page).click();
      await expect(page).toHaveURL('/equipment');
      await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
    });

    test('前の画面（S-07。探す条件が URL にある）から開いたら、キャンセルで、その条件のまま戻る（履歴で1つ戻る）', async ({ page }) => {
      await loginAs(page, 'soumu');
      await mockApis(page);
      await page.goto('/equipment?keyword=abc');
      await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
      await page.getByRole('button', { name: '＋ 新規登録' }).click();
      await expect(page).toHaveURL('/equipment/new');
      await cancelButton(page).click();
      await expect(page).toHaveURL('/equipment?keyword=abc');
    });

    test('アドレスを直接開いたとき（前の画面の記録がない）：登録のキャンセルは S-07 に戻る', async ({ page }) => {
      // openNew は、ログインのあと、アドレスを開き直す（goto）ので、画面を開き直したのと同じで、前の画面の記録はない
      await openNew(page);
      await cancelButton(page).click();
      await expect(page).toHaveURL('/equipment');
    });

    test('入力を変えていると、確認のダイアログが出る。「キャンセル」では何も起きず、「はい」で戻る', async ({ page }) => {
      await loginAs(page, 'soumu');
      await mockApis(page);
      await page.getByRole('button', { name: '＋ 新規登録' }).click();
      await field(page, 'メーカー').fill('Dell');
      await cancelButton(page).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(MSG.cancelConfirm, { exact: true })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'はい', exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL('/equipment/new');
      await expect(field(page, 'メーカー')).toHaveValue('Dell');
      await cancelButton(page).click();
      await page.getByRole('dialog').getByRole('button', { name: 'はい', exact: true }).click();
      await expect(page).toHaveURL('/equipment');
    });

    test('種別の自動選択で変わったものも「変えた」に入る（管理番号を入れて消しても、種別が変わっていれば確認が出る）', async ({ page }) => {
      await openNew(page);
      await requiredField(page, '管理番号').fill('A');
      await requiredField(page, '管理番号').fill('');
      await expect(selectText(page, '種別')).toHaveText('PC');
      await cancelButton(page).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    });

    test('日付を途中までしか入れていないときも「変えた」に入り、確認が出る', async ({ page }) => {
      await openNew(page);
      await field(page, '購入日').focus();
      await page.keyboard.type('12');
      await cancelButton(page).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    });

    test('確認が出ているとき Esc キーを押すと、閉じるだけで戻らない。入力は残る', async ({ page }) => {
      await openNew(page);
      await field(page, 'メーカー').fill('Dell');
      await cancelButton(page).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL('/equipment/new');
      await expect(field(page, 'メーカー')).toHaveValue('Dell');
    });
  });

  test.describe('権限と、読み込めないとき', () => {
    test('権限項目がない人（一般社員）：登録の画面は S-19（権限がない）。種別の API も呼ばない', async ({ page }) => {
      await loginAs(page, 'ippan');
      const mock = await mockApis(page);
      await page.goto('/equipment/new');
      await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.forbidden);
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'forbidden');
      await expect(page.getByRole('button', { name: '登録する' })).toHaveCount(0);
      expect(mock.categoryCalls).toBe(0);
    });

    test('権限項目がない人（一般社員）：編集の画面も S-19（権限がない）。種別・備品の API も呼ばない', async ({ page }) => {
      await loginAs(page, 'ippan');
      const mock = await mockApis(page);
      await page.goto('/equipment/101/edit');
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'forbidden');
      expect(mock.categoryCalls).toBe(0);
      expect(mock.getCount).toBe(0);
    });

    test('ログインしていないと、ログイン画面に移る（アドレスの redirect に、開こうとした画面が付く）', async ({ page }) => {
      await page.goto('/equipment/new');
      await expect(page).toHaveURL(/\/login\?redirect=/);
      expect(decodeURIComponent(new URL(page.url()).searchParams.get('redirect') ?? '')).toBe('/equipment/new');
    });

    test('登録の権限（EQUIPMENT_CREATE）だけがない人：登録は S-19（権限がない）、編集は開ける', async ({ page }) => {
      await loginAs(page, 'soumu');
      await withoutPermissions(page, ['EQUIPMENT_CREATE']);
      const mock = await mockApis(page);
      await page.goto('/equipment/new');
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'forbidden');
      expect(mock.categoryCalls).toBe(0);
      await page.goto('/equipment/101/edit');
      await expect(page.getByTestId('management-no-view')).toBeVisible();
    });

    test('編集の権限（EQUIPMENT_UPDATE）だけがない人：編集は S-19（権限がない。備品の API も呼ばない）、登録は開ける', async ({ page }) => {
      await loginAs(page, 'soumu');
      await withoutPermissions(page, ['EQUIPMENT_UPDATE']);
      const mock = await mockApis(page);
      await page.goto('/equipment/101/edit');
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'forbidden');
      expect(mock.getCount).toBe(0);
      await page.goto('/equipment/new');
      await expect(requiredField(page, '管理番号')).toBeVisible();
    });

    for (const id of ['0', '-1', 'abc', '01', '1.5', '1'.repeat(19)]) {
      test(`編集のアドレスの id が正の整数でない（${id}）：S-19（見つからない）。備品の API は呼ばない`, async ({ page }) => {
        const mock = await openEditUnchecked(page, id);
        await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE.notFound);
        await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'notFound');
        expect(mock.getCount).toBe(0);
      });
    }

    for (const reply of [
      { status: 404, kind: 'notFound' },
      { status: 403, kind: 'forbidden' },
      { status: 500, kind: 'systemError' },
    ] as const) {
      test(`編集する備品の読み込みが ${reply.status}：S-19（${reply.kind}）が出る`, async ({ page }) => {
        await loginAs(page, 'soumu');
        const mock = await mockApis(page);
        mock.getReply = { status: reply.status, message: 'x' };
        await page.goto('/equipment/101/edit');
        await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', reply.kind);
        await expect(page.getByTestId('error-page')).toHaveText(ERROR_PAGE[reply.kind]);
        await expect(page.getByRole('button', { name: '保存する' })).toHaveCount(0);
      });
    }

    test('種別の読み込みが失敗：S-19（システムの不具合）が出る', async ({ page }) => {
      await loginAs(page, 'soumu');
      await mockApis(page);
      await page.route('**/api/categories', (route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(fail({ status: 500, message: 'x' })) }),
      );
      await page.goto('/equipment/new');
      await expect(page.getByTestId('error-page')).toHaveAttribute('data-kind', 'systemError');
    });
  });

  test.describe('編集：画面の表示', () => {
    test('備品の値が入った状態で開く。管理番号は表示のみ、最終確認日は日付の表示', async ({ page }) => {
      const mock = await openEdit(page);
      // 開発用のサーバー（Vite）は、画面を2回描いて読み込みを2回呼ぶことがあるので、1回以上で確かめる
      expect(mock.getCount).toBeGreaterThanOrEqual(1);
      await expect(page.getByRole('heading', { name: '備品登録・編集' })).toBeVisible();
      await expect(page.getByTestId('management-no-view')).toHaveText('A001');
      await expect(page.getByLabel('管理番号')).toHaveCount(0);
      await expect(selectText(page, '種別')).toHaveText('PC');
      await expect(field(page, 'メーカー')).toHaveValue('Lenovo');
      await expect(field(page, 'モデル')).toHaveValue('ThinkPad X1');
      await expect(field(page, 'シリアルNo')).toHaveValue('SN-0001');
      await expect(field(page, 'サイズ')).toHaveValue('14インチ');
      await expect(field(page, '解像度')).toHaveValue('1920×1080');
      await expect(selectText(page, '昇降')).toHaveText('あり');
      await expect(selectText(page, 'ピボット')).toHaveText('なし');
      await expect(field(page, '購入日')).toHaveValue('2025-04-01');
      await expect(field(page, '保証期日')).toHaveValue('2028-03-31');
      await expect(selectText(page, '管理状態')).toHaveText('管理中');
      await expect(page.getByTestId('last-confirmed-on')).toHaveText('2026/11/29');
      await expect(field(page, '備考')).toHaveValue('1階の棚');
      await expect(submitButton(page, '保存する')).toBeVisible();
      await expect(submitButton(page, '登録する')).toHaveCount(0);
      await expect(page.getByTestId('status-view')).toHaveCount(0);
    });

    test('空の項目は空で出る。昇降・ピボットが null なら「未設定」。最終確認日がなければ「―」', async ({ page }) => {
      await openEdit(
        page,
        detail({ maker: null, model: null, serialNo: null, size: null, resolution: null, heightAdjustable: null, pivot: null, purchasedOn: null, warrantyUntil: null, lastConfirmedOn: null, note: null }),
      );
      for (const label of ['メーカー', 'モデル', 'シリアルNo', 'サイズ', '解像度', '購入日', '保証期日', '備考']) {
        await expect(field(page, label)).toHaveValue('');
      }
      await expect(selectText(page, '昇降')).toHaveText('未設定');
      await expect(selectText(page, 'ピボット')).toHaveText('未設定');
      await expect(page.getByTestId('last-confirmed-on')).toHaveText('―');
    });

    test('管理状態の選択肢は、管理中・廃棄・不明', async ({ page }) => {
      await openEdit(page);
      await selectText(page, '管理状態').click();
      await expect(page.getByRole('option')).toHaveText(['管理中', '廃棄', '不明']);
    });

    test('管理状態が廃棄の備品：廃棄日が入った状態で、入力できる', async ({ page }) => {
      await openEdit(page, detail({ status: 'DISPOSED', disposedOn: '2026-10-01' }));
      await expect(selectText(page, '管理状態')).toHaveText('廃棄');
      await expect(field(page, '廃棄日')).toBeEnabled();
      await expect(field(page, '廃棄日')).toHaveValue('2026-10-01');
    });

    test('管理中の備品：廃棄日の欄は入力できない', async ({ page }) => {
      await openEdit(page);
      await expect(field(page, '廃棄日')).toBeDisabled();
    });

    test('備品の種別が消されている：種別は未選択で出る。そのまま保存すると「種別を選んでください」', async ({ page }) => {
      const mock = await openEdit(page, detail({ categoryId: 99, categoryName: '消された種別' }));
      await expect(selectText(page, '種別')).toHaveText('選んでください');
      await submitButton(page, '保存する').click();
      await expect(page.getByText(MSG.noCategory)).toBeVisible();
      expect(mock.putBodies).toEqual([]);
      await choose(page, '種別', 'カメラ');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body.categoryId).toBe(4);
    });

    test('編集では、管理番号を使った種別の自動選択はしない（管理番号は変えられず、種別はいまのまま）', async ({ page }) => {
      await openEdit(page, detail({ managementNo: 'E010', categoryId: 1, categoryName: 'PC' }));
      await expect(selectText(page, '種別')).toHaveText('PC');
    });

    test('狭い画面（幅 400px）：欄が縦に並び、横にスクロールしない', async ({ page }) => {
      await openEdit(page);
      // 広いときは、メーカーとモデルが横に並ぶ（同じ高さ）
      const wideMaker = await field(page, 'メーカー').boundingBox();
      const wideModel = await field(page, 'モデル').boundingBox();
      expect(wideMaker && wideModel && Math.abs(wideModel.y - wideMaker.y) < 2 && wideModel.x > wideMaker.x).toBe(true);
      await page.setViewportSize({ width: 400, height: 900 });
      const maker = await field(page, 'メーカー').boundingBox();
      const model = await field(page, 'モデル').boundingBox();
      expect(maker && model && model.y > maker.y + maker.height - 1).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });

  test.describe('編集：管理状態と廃棄日', () => {
    test('廃棄にすると廃棄日を入力できる。廃棄以外に戻すと、廃棄日は空になり、入力できなくなる', async ({ page }) => {
      await openEdit(page);
      await choose(page, '管理状態', '廃棄');
      await expect(field(page, '廃棄日')).toBeEnabled();
      await field(page, '廃棄日').fill('2026-10-01');
      await choose(page, '管理状態', '不明');
      await expect(field(page, '廃棄日')).toBeDisabled();
      await expect(field(page, '廃棄日')).toHaveValue('');
      // もう一度廃棄にしても、前の廃棄日は戻らない
      await choose(page, '管理状態', '廃棄');
      await expect(field(page, '廃棄日')).toHaveValue('');
    });

    test('廃棄以外に変えると、廃棄日の誤りの文も消える', async ({ page }) => {
      await openEdit(page);
      await choose(page, '管理状態', '廃棄');
      await submitButton(page, '保存する').click();
      await expect(field(page, '廃棄日')).toHaveAccessibleDescription(MSG.noDisposedOn);
      await choose(page, '管理状態', '管理中');
      await expect(field(page, '廃棄日')).toHaveAccessibleDescription('');
    });

    test('廃棄日が空：「廃棄日を入力してください」。API は呼ばない', async ({ page }) => {
      const mock = await openEdit(page);
      await choose(page, '管理状態', '廃棄');
      await submitButton(page, '保存する').click();
      await expect(field(page, '廃棄日')).toHaveAccessibleDescription(MSG.noDisposedOn);
      expect(mock.putBodies).toEqual([]);
    });

    test('廃棄日：今日は通り、明日以降は「今日以前」の誤り', async ({ page }) => {
      const mock = await openEdit(page);
      await choose(page, '管理状態', '廃棄');
      await field(page, '廃棄日').fill(japanDate(1));
      await submitButton(page, '保存する').click();
      await expect(field(page, '廃棄日')).toHaveAccessibleDescription(MSG.disposedOnFuture);
      expect(mock.putBodies).toEqual([]);
      await field(page, '廃棄日').fill(japanDate(0));
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body).toMatchObject({ status: 'DISPOSED', disposedOn: japanDate(0) });
    });

    test('廃棄日：購入日と同じ日は通り、前の日は「購入日以降」の新しい文が出る', async ({ page }) => {
      const mock = await openEdit(page, detail({ purchasedOn: '2025-04-01' }));
      await choose(page, '管理状態', '廃棄');
      await field(page, '廃棄日').fill('2025-03-31');
      await submitButton(page, '保存する').click();
      await expect(field(page, '廃棄日')).toHaveAccessibleDescription(MSG.disposedBeforePurchase);
      expect(mock.putBodies).toEqual([]);
      await field(page, '廃棄日').fill('2025-04-01');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
    });

    test('廃棄日を途中までしか入れていない：「廃棄日は今日以前の日付を入力してください」が出て、送らない', async ({ page }) => {
      const mock = await openEdit(page);
      await choose(page, '管理状態', '廃棄');
      await field(page, '廃棄日').focus();
      await page.keyboard.type('12');
      await submitButton(page, '保存する').click();
      await expect(field(page, '廃棄日')).toHaveAccessibleDescription(MSG.disposedOnFuture);
      expect(mock.putBodies).toEqual([]);
    });

    test('貸出中の備品を廃棄にして保存：「貸出中の備品は廃棄にできません」が管理状態の欄の下に出て、送らない', async ({ page }) => {
      const mock = await openEdit(page, detail({ loanStatus: 'LENT', borrowerName: '開発 一般' }));
      await choose(page, '管理状態', '廃棄');
      await field(page, '廃棄日').fill(japanDate(0));
      await submitButton(page, '保存する').click();
      await expect(page.getByText(MSG.lentCannotDispose)).toBeVisible();
      await expect(page.getByRole('combobox', { name: /^管理状態/ })).toHaveAttribute('aria-invalid', 'true');
      expect(mock.putBodies).toEqual([]);
    });

    test('サーバーが、管理状態の誤り（画面を開いたあとに貸し出された）を 400 で返した：管理状態の欄の下にサーバーの文が出る', async ({ page }) => {
      const mock = await openEdit(page);
      mock.saveReply = { status: 400, message: '入力内容に誤りがあります。', errors: [{ field: 'status', message: MSG.lentCannotDispose }] };
      await choose(page, '管理状態', '廃棄');
      await field(page, '廃棄日').fill(japanDate(0));
      await submitButton(page, '保存する').click();
      await expect(page.getByText(MSG.lentCannotDispose)).toBeVisible();
      await expect(page.getByRole('combobox', { name: /^管理状態/ })).toHaveAttribute('aria-invalid', 'true');
      await expect(bar(page)).toHaveCount(0);
      expect(mock.putBodies).toHaveLength(1);
    });

    test('貸出中の備品でも、不明にはできる（廃棄にしなければ送れる）', async ({ page }) => {
      const mock = await openEdit(page, detail({ loanStatus: 'LENT', borrowerName: '開発 一般' }));
      await choose(page, '管理状態', '不明');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body).toMatchObject({ status: 'MISSING', disposedOn: null });
    });

    test('貸出中の備品でも、廃棄にしていなければ、そのまま保存できる', async ({ page }) => {
      const mock = await openEdit(page, detail({ loanStatus: 'LENT', borrowerName: '開発 一般' }));
      await field(page, '備考').fill('貸出中のメモ');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body).toMatchObject({ status: 'MANAGED', note: '貸出中のメモ' });
    });
  });

  test.describe('編集：送る値と成功のあと', () => {
    test('何も変えずに「保存する」を押すと、C-04 に、いまの値すべてと version が送られる。管理番号・最終確認日は送らない', async ({ page }) => {
      const mock = await openEdit(page);
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      await expect(bar(page)).toHaveText('保存しました（A001）');
      expect(mock.putBodies).toEqual([
        {
          id: 101,
          body: {
            categoryId: 1,
            maker: 'Lenovo',
            model: 'ThinkPad X1',
            serialNo: 'SN-0001',
            size: '14インチ',
            resolution: '1920×1080',
            heightAdjustable: true,
            pivot: false,
            purchasedOn: '2025-04-01',
            warrantyUntil: '2028-03-31',
            note: '1階の棚',
            status: 'MANAGED',
            disposedOn: null,
            version: 3,
          },
        },
      ]);
      const keys = Object.keys(mock.putBodies[0].body);
      for (const unused of ['managementNo', 'lastConfirmedOn']) {
        expect(keys).not.toContain(unused);
      }
    });

    test('項目を変えて保存：変えた値が送られる。空にした項目は null で送る（送り忘れると空になるため）', async ({ page }) => {
      const mock = await openEdit(page);
      await field(page, 'メーカー').fill('  Dell  ');
      await field(page, 'モデル').fill('');
      await field(page, '備考').fill('');
      await choose(page, '昇降', '未設定');
      await choose(page, 'ピボット', 'あり');
      await field(page, '購入日').fill('');
      await field(page, '保証期日').fill('');
      await choose(page, '種別', 'モニター');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body).toMatchObject({
        categoryId: 5,
        maker: 'Dell',
        model: null,
        note: null,
        heightAdjustable: null,
        pivot: true,
        purchasedOn: null,
        warrantyUntil: null,
        version: 3,
      });
    });

    test('廃棄にして保存：status が DISPOSED、disposedOn に入力した日付が送られる', async ({ page }) => {
      const mock = await openEdit(page);
      await choose(page, '管理状態', '廃棄');
      await field(page, '廃棄日').fill('2026-10-01');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body).toMatchObject({ status: 'DISPOSED', disposedOn: '2026-10-01' });
    });

    test('廃棄だった備品を管理中に戻して保存：disposedOn は null で送る', async ({ page }) => {
      const mock = await openEdit(page, detail({ status: 'DISPOSED', disposedOn: '2026-10-01' }));
      await choose(page, '管理状態', '管理中');
      await submitButton(page, '保存する').click();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies[0].body).toMatchObject({ status: 'MANAGED', disposedOn: null });
    });

    test('帯の管理番号と、移り先の id は、C-04 が返した値（C-02 の値やアドレスの id ではない）。Enter キーでも保存できる。成功の帯は緑（role=status）', async ({ page }) => {
      const mock = await openEdit(page, detail({ managementNo: 'M0042' }));
      mock.returned = { id: 202, managementNo: 'RET-42' };
      await field(page, 'メーカー').press('Enter');
      await expect(page).toHaveURL('/equipment/202');
      await expect(bar(page)).toHaveText('保存しました（RET-42）');
      await expect(bar(page)).toHaveAttribute('role', 'status');
      expect(mock.putBodies).toHaveLength(1);
    });
  });

  test.describe('編集：操作できなかったとき（C-04）', () => {
    test('409（ほかの人が先に保存した）：赤の帯に画面設計の文。画面は開いたまま、入力は残り、自動では読み直さない', async ({ page }) => {
      const mock = await openEdit(page);
      mock.saveReply = { status: 409, message: MSG.conflict };
      const loaded = mock.getCount;
      await field(page, 'メーカー').fill('Dell');
      await submitButton(page, '保存する').click();
      await expect(bar(page)).toHaveText(MSG.conflict);
      await expect(bar(page)).toHaveAttribute('role', 'alert');
      await expect(page).toHaveURL('/equipment/101/edit');
      await expect(field(page, 'メーカー')).toHaveValue('Dell');
      expect(mock.getCount).toBe(loaded);
      expect(mock.putBodies).toHaveLength(1);
      // 画面を開き直すと、最新の値を読む
      mock.detail = detail({ maker: 'HP', version: 4 });
      await page.reload();
      await expect(field(page, 'メーカー')).toHaveValue('HP');
      expect(mock.getCount).toBeGreaterThan(loaded);
    });

    test('404（備品が削除された）：赤の帯に「対象が見つかりません。」', async ({ page }) => {
      const mock = await openEdit(page);
      mock.saveReply = { status: 404, message: MSG.notFound };
      await submitButton(page, '保存する').click();
      await expect(bar(page)).toHaveText(MSG.notFound);
      await expect(page).toHaveURL('/equipment/101/edit');
    });

    for (const reply of [
      { status: 403, message: MSG.forbidden },
      { status: 503, message: MSG.busy },
      { status: 500, message: MSG.system },
    ]) {
      test(`${reply.status}：赤の帯にサーバーの文が出る。画面は開いたまま`, async ({ page }) => {
        const mock = await openEdit(page);
        mock.saveReply = reply;
        await submitButton(page, '保存する').click();
        await expect(bar(page)).toHaveText(reply.message);
        await expect(page).toHaveURL('/equipment/101/edit');
        await expect(submitButton(page, '保存する')).toBeEnabled();
      });
    }

    test('400（入力の誤り）：サーバーの文が、その欄の下に出る', async ({ page }) => {
      const mock = await openEdit(page);
      mock.saveReply = { status: 400, message: '入力内容に誤りがあります。', errors: [{ field: 'purchasedOn', message: MSG.purchasedOnFuture }] };
      await submitButton(page, '保存する').click();
      await expect(field(page, '購入日')).toHaveAccessibleDescription(MSG.purchasedOnFuture);
      await expect(bar(page)).toHaveCount(0);
      await expect(page).toHaveURL('/equipment/101/edit');
    });

    test('二重押し：送っている間は「保存する」も「キャンセル」も押せず、1回しか送らない', async ({ page }) => {
      const mock = await openEdit(page);
      const g = gate();
      mock.saveGate = g.promise;
      await submitButton(page, '保存する').click();
      await expect(submitButton(page, '保存する')).toBeDisabled();
      await expect(cancelButton(page)).toBeDisabled();
      await submitButton(page, '保存する').click({ force: true });
      expect(mock.putBodies).toHaveLength(1);
      g.release();
      await expect(page).toHaveURL('/equipment/101');
      expect(mock.putBodies).toHaveLength(1);
    });
  });

  test.describe('編集：キャンセル', () => {
    test('アドレスを直接開いて、何も変えずにキャンセル：S-08（備品の詳細）のアドレスに戻る', async ({ page }) => {
      await openEdit(page);
      await cancelButton(page).click();
      await expect(page).toHaveURL('/equipment/101');
    });

    test('変えたあとで、元の値に戻した：「変えていない」ので、確認なしで戻る', async ({ page }) => {
      await openEdit(page);
      await field(page, 'メーカー').fill('Dell');
      await field(page, 'メーカー').fill('Lenovo');
      await cancelButton(page).click();
      await expect(page).toHaveURL('/equipment/101');
    });

    test('変えているときの確認：「はい」で戻る', async ({ page }) => {
      await openEdit(page);
      await field(page, '備考').fill('変えた');
      await cancelButton(page).click();
      await expect(page.getByRole('dialog').getByText(MSG.cancelConfirm, { exact: true })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: 'はい', exact: true }).click();
      await expect(page).toHaveURL('/equipment/101');
    });
  });
});

/** :id の形の誤りを調べるため、備品の API を差し替えたうえで、id をそのまま URL に入れて開く */
async function openEditUnchecked(page: Page, id: string): Promise<Mock> {
  await loginAs(page, 'soumu');
  const mock = await mockApis(page);
  await page.route(/\/api\/equipment\/[^/?]+$/, async (route) => {
    mock.getCount += 1;
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify(fail({ status: 404, message: MSG.notFound })) });
  });
  await page.goto(`/equipment/${id}/edit`);
  return mock;
}
