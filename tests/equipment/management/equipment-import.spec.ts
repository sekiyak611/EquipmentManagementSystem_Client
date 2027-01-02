// S-20 備品の一括登録（移行）の画面のテスト（画面設計 21章、詳細設計 equipment/management/S-20_備品の一括登録.md、テスト方針 5章）。
// 期待する結果は、実装ではなく、画面設計 21章と S-20 の詳細設計（3章の項目、4章の入力チェック、5章の操作、6章の状態、
// 7章の API、8章の移り方、9章のメッセージ、10章の判断）から決めた。
//
// 画面の大きさ：S-20 は PC だけの画面（画面一覧 7章）なので、動きのテストは PC の大きさだけで動かす。
// 詳細設計 2.3 の「スマートフォンで開いても、画面全体は横にスクロールさせない」は、「画面の大きさ」の組で、両方の大きさで確かめる。
//
// 本物の Server で確かめるもの（どれも備品を足さない）：ログイン、権限項目、I-02 の「列名が違う」「空のファイル」
// 「行のエラー」「見出しだけのファイル」。
// 件数が 0 でない成功と、そのほかの失敗は、page.route で I-02 を差し替える。
// 本物の備品を足すと、ほかのテストの前提（データ）が崩れるため。Server 側の登録の動きは、I-02 の Server のテストが確かめている。
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

// ---- 画面設計 14章・21章、メッセージ一覧の文（一字も変えずに写したもの） ----
const MSG = {
  guide1: '取り込むファイル（CSV。1行目は列名）',
  guide2:
    '列：管理番号 *、メーカー、モデル、シリアルNo、サイズ、解像度、昇降、ピボット、購入日、保証期日、廃棄日、管理状態 *、最終確認日、備考',
  noFile: 'ファイルを選んでください',
  notCsv: 'CSVファイルを選んでください',
  tooLarge: 'ファイルが大きすぎます（1MBまで）',
  wrongHeader:
    '1行目の列名が違います。管理番号,メーカー,モデル,シリアルNo,サイズ,解像度,昇降,ピボット,購入日,保証期日,廃棄日,管理状態,最終確認日,備考 の順にしてください',
  rowErrors: 'エラーがあったため、登録していません。直してからもう一度アップロードしてください。',
  noManagementNo: '管理番号を入力してください',
  noCategory: '管理番号の頭文字に合う種別がありません',
  duplicated: '同じ管理番号が複数の行にあります',
  registered: 'この管理番号はすでに登録されています',
  noStatus: '管理状態を入力してください',
  forbidden: 'この操作を行う権限がありません。',
  busy: 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。',
  system: '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。',
  created: (n: number) => `${n}件の備品を登録しました`,
  pageForbidden: 'このページを見る権限がありません。',
};

/** CSV の1行目（画面設計 21.2） */
const HEADER = '管理番号,メーカー,モデル,シリアルNo,サイズ,解像度,昇降,ピボット,購入日,保証期日,廃棄日,管理状態,最終確認日,備考';
/** ファイルの大きさの上限（1MB。ちょうどは通る） */
const MAX_BYTES = 1_048_576;
/** MUI の error の色 */
const RED = 'rgb(211, 47, 47)';

const IMPORT_API = '**/api/imports/equipment';

type ErrorRow = { field: null; row: number; managementNo?: string; message: string };

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: '備品の一括登録（移行）' });
const resultHeading = (page: Page) => page.getByRole('heading', { level: 2, name: '結果', exact: true });
const fileInput = (page: Page) => page.getByLabel('ファイル', { exact: true });
const uploadButton = (page: Page) => page.getByRole('button', { name: 'アップロード', exact: true });
const success = (page: Page) => page.getByTestId('equipment-import-success');
const errorTable = (page: Page) => page.getByTestId('equipment-import-errors');
const errorRows = (page: Page) => page.getByTestId('equipment-import-error-row');
const overall = (page: Page) => page.getByText(MSG.rowErrors, { exact: true });
const band = (page: Page) => page.getByTestId('message-bar');

/** 総務でログインして、S-20 を開く */
async function openScreen(page: Page): Promise<void> {
  await loginAs(page, 'soumu');
  await page.goto('/equipment/import');
  await expect(heading(page)).toBeVisible();
}

async function choose(page: Page, name: string, content: string | Buffer): Promise<void> {
  await fileInput(page).setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: typeof content === 'string' ? Buffer.from(content) : content,
  });
}

async function upload(page: Page, name: string, content: string | Buffer): Promise<void> {
  await choose(page, name, content);
  await uploadButton(page).click();
}

/** 決まった1行目に、行を足した CSV */
const csv = (...rows: string[]) => `\uFEFF${[HEADER, ...rows].join('\r\n')}\r\n`;

/** 14列の1行。管理番号、メーカー、管理状態のほかは空 */
const line = (managementNo: string, maker: string, status: string) =>
  [managementNo, maker, '', '', '', '', '', '', '', '', '', status, '', ''].join(',');

const successReply = (createdCount: number) => (route: Route) =>
  route.fulfill({
    status: 201,
    json: { status: 201, message: '処理が正常に完了しました。', data: { createdCount }, errors: null },
  });

const failReply = (status: number, message: string, errors: unknown[] | null = null) => (route: Route) =>
  route.fulfill({ status, json: { status, message, data: null, errors } });

const rowErrorReply = (errors: ErrorRow[], message = MSG.rowErrors) => failReply(400, message, errors);

/** I-02 を差し替え、呼ばれた回数を数える */
async function mockImport(page: Page, reply: (route: Route) => Promise<void>): Promise<{ count: number }> {
  const calls = { count: 0 };
  await page.unroute(IMPORT_API);
  await page.route(IMPORT_API, async (route) => {
    calls.count += 1;
    await reply(route);
  });
  return calls;
}

/** 返事を止めておき、release() で返す */
function held(reply: (route: Route) => Promise<void>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return {
    release,
    reply: async (route: Route) => {
      await gate;
      await reply(route);
    },
  };
}

/** 画面から取り込みの API が呼ばれた記録 */
function watchCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/imports/')) {
      calls.push(request.method());
    }
  });
  return calls;
}

async function expectSuccess(page: Page, createdCount: number): Promise<void> {
  await expect(success(page)).toHaveText(MSG.created(createdCount));
}

/** 「結果」に何も出ていない（見出しだけ） */
async function expectNoResult(page: Page): Promise<void> {
  await expect(resultHeading(page)).toBeVisible();
  await expect(success(page)).toHaveCount(0);
  await expect(errorTable(page)).toHaveCount(0);
  await expect(overall(page)).toHaveCount(0);
  // 見出しの下には、文も何も出ない（詳細設計 6章）
  await expect(resultHeading(page).locator('xpath=following-sibling::*')).toHaveCount(0);
}

/** ファイル欄のすぐ下の文（欄の説明として結び付いている） */
async function expectFileError(page: Page, message: string): Promise<void> {
  await expect(fileInput(page)).toHaveAccessibleDescription(message);
  await expect(fileInput(page)).toHaveAttribute('aria-invalid', 'true');
}

async function expectNoFileError(page: Page): Promise<void> {
  await expect(fileInput(page)).toHaveAttribute('aria-invalid', 'false');
  await expect(fileInput(page)).toHaveAccessibleDescription('');
}

/** 画面全体が、横にはみ出している幅 */
const pageOverflow = (page: Page) =>
  // スマートフォンでは、はみ出すと window.innerWidth も広がるので、clientWidth と比べる
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('S-20 備品の一括登録（移行）', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'S-20 は PC だけの画面（画面一覧 7章）。狭い画面の見え方は「画面の大きさ」の組で確かめる');
  });

  test.describe('表示・移り方・権限', () => {
    test('メニューの「ユーザの一括登録（移行）」の後ろから開き、開いただけでは API を呼ばない', async ({ page }) => {
      const calls = watchCalls(page);
      await loginAs(page, 'soumu');
      const links = page.getByTestId('header-menu').getByRole('link');
      await expect(links.filter({ hasText: '備品の一括登録（移行）' })).toBeVisible();
      const names = await links.allInnerTexts();
      expect(names[names.indexOf('備品の一括登録（移行）') - 1]).toBe('ユーザの一括登録（移行）');

      await links.filter({ hasText: '備品の一括登録（移行）' }).click();

      await expect(page).toHaveURL('/equipment/import');
      await expect(heading(page)).toBeVisible();
      await expect(uploadButton(page)).toBeEnabled();
      await expect(fileInput(page)).toBeEnabled();
      await expectNoResult(page);
      await expect(band(page)).toHaveCount(0);
      expect(calls).toEqual([]);
    });

    test('見出し、列の案内の2行、ファイル欄と「アップロード」、「結果」の順に出る', async ({ page }) => {
      await openScreen(page);

      await expect(page.getByRole('heading', { level: 2 })).toHaveText(['結果']);
      await expect(fileInput(page)).toHaveAttribute('type', 'file');
      await expect(fileInput(page)).toHaveAttribute('accept', '.csv');
      await expectNoFileError(page);
      const box = async (part: Locator) => {
        await expect(part).toBeVisible();
        const { y, height } = (await part.boundingBox())!;
        return { top: y, bottom: y + height };
      };
      const title = await box(heading(page));
      const guide1 = await box(page.getByText(MSG.guide1, { exact: true }));
      const guide2 = await box(page.getByText(MSG.guide2, { exact: true }));
      const input = await box(fileInput(page));
      const button = await box(uploadButton(page));
      const result = await box(resultHeading(page));
      // 見出し → 案内の1行目 → 2行目 → ファイル欄とボタン → 「結果」の順に、上から並ぶ
      expect(title.bottom).toBeLessThanOrEqual(guide1.top);
      expect(guide1.bottom).toBeLessThanOrEqual(guide2.top);
      expect(guide2.bottom).toBeLessThanOrEqual(input.top);
      expect(guide2.bottom).toBeLessThanOrEqual(button.top);
      expect(input.bottom).toBeLessThanOrEqual(result.top);
      expect(button.bottom).toBeLessThanOrEqual(result.top);
    });

    test('EQUIPMENT_CREATE を持たない人には、メニューに出ず、開くと権限がない画面になり、API を呼ばない', async ({ page }) => {
      const calls = watchCalls(page);
      await loginAs(page, 'ippan');
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '備品の一括登録（移行）' })).toHaveCount(0);

      await page.goto('/equipment/import');

      await expect(page.getByText(MSG.pageForbidden, { exact: true })).toBeVisible();
      await expect(heading(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveCount(0);
      expect(calls).toEqual([]);
      await page.getByRole('link', { name: '最初の画面へ' }).click();
      await expect(page).toHaveURL('/my-equipment');
    });

    test('ログインしていなければ、ログイン画面に移る', async ({ page }) => {
      await page.goto('/equipment/import');
      await expect(page).toHaveURL('/login?redirect=%2Fequipment%2Fimport');
    });

    test('ほかの画面に移ってから戻ると、選んだファイルと結果は残らない', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, successReply(1));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, 1);
      await choose(page, 'b.csv', csv());

      const links = page.getByTestId('header-menu').getByRole('link');
      await links.filter({ hasText: '備品一覧' }).click();
      await expect(page).toHaveURL('/equipment');
      await links.filter({ hasText: '備品の一括登録（移行）' }).click();

      await expect(heading(page)).toBeVisible();
      await expectNoResult(page);
      await expect(fileInput(page)).toHaveValue('');
    });
  });

  test.describe('アップロードの前の入力チェック', () => {
    for (const [name, fileName, content, message] of [
      ['ファイルを選んでいない', null, '', MSG.noFile],
      ['拡張子が .csv でない', 'a.txt', 'x', MSG.notCsv],
      ['拡張子が .csv でなく、大きすぎる（最初の1つだけ出す）', 'a.xlsx', Buffer.alloc(MAX_BYTES + 1, 'a'), MSG.notCsv],
      ['1MB より1バイト大きい', 'big.csv', Buffer.alloc(MAX_BYTES + 1, 'a'), MSG.tooLarge],
    ] as const) {
      test(`${name}と、欄の下に文が出て、API を呼ばない`, async ({ page }) => {
        await openScreen(page);
        const calls = await mockImport(page, successReply(0));
        if (fileName !== null) {
          await choose(page, fileName, content);
        }

        await uploadButton(page).click();

        await expectFileError(page, message);
        await expectNoResult(page);
        await expect(band(page)).toHaveCount(0);
        expect(calls.count).toBe(0);
        // まだ送っていないので、選んだファイルは外さない
        await expect(fileInput(page)).toHaveValue(fileName === null ? '' : new RegExp(`${fileName}$`));
      });
    }

    test('ファイルを選んだあとで選択をなくして押すと、「ファイルを選んでください」になり、API を呼ばない', async ({ page }) => {
      await openScreen(page);
      const calls = await mockImport(page, successReply(0));
      await choose(page, 'a.csv', csv());
      await fileInput(page).setInputFiles([]);

      await uploadButton(page).click();

      await expectFileError(page, MSG.noFile);
      expect(calls.count).toBe(0);
    });

    for (const [name, fileName, content] of [
      ['ちょうど 1MB のファイル', 'max.csv', Buffer.alloc(MAX_BYTES, 'a')],
      ['拡張子が大文字の .CSV', 'A.CSV', csv()],
    ] as const) {
      test(`${name}は、送る`, async ({ page }) => {
        await openScreen(page);
        const calls = await mockImport(page, successReply(0));

        await upload(page, fileName, content);

        await expectSuccess(page, 0);
        await expectNoFileError(page);
        expect(calls.count).toBe(1);
      });
    }

    test('ファイルを選び直すと欄の下の文は消え、画面のチェックの誤りでは前の結果を残す', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, successReply(2));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, 2);

      await upload(page, 'a.txt', 'x');
      await expectFileError(page, MSG.notCsv);
      await expectSuccess(page, 2);

      await choose(page, 'b.csv', csv());
      await expectNoFileError(page);
      await expectSuccess(page, 2);
    });

    test('行のエラーの一覧は、画面のチェックの誤りでも、ファイルを選び直しても残る', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, rowErrorReply([{ field: null, row: 2, message: MSG.noManagementNo }]));
      await upload(page, 'a.csv', csv());
      await expect(errorRows(page)).toHaveCount(1);

      await upload(page, 'a.txt', 'x');
      await expectFileError(page, MSG.notCsv);
      await choose(page, 'b.csv', csv());
      await expectNoFileError(page);

      await expect(overall(page)).toBeVisible();
      await expect(errorRows(page)).toHaveCount(1);
    });
  });

  test.describe('アップロード', () => {
    test('選んだファイルを file の項目で、CSRF の合言葉を付けて送る', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, successReply(1));
      await choose(page, 'equipment.csv', csv(line('A9001', 'テスト製作所', '管理中')));

      const [request] = await Promise.all([page.waitForRequest(IMPORT_API), uploadButton(page).click()]);

      expect(request.method()).toBe('POST');
      expect(new URL(request.url()).pathname).toBe('/api/imports/equipment');
      const headers = await request.allHeaders();
      expect(headers['x-xsrf-token']).toBeTruthy();
      expect(headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
      expect(request.postData()).toContain('name="file"; filename="equipment.csv"');
      expect(request.postData()).toContain('A9001');
    });

    test('成功すると、件数の文を「結果」に出し、帯は出さず、選んだファイルを外す', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, successReply(30));

      await upload(page, 'a.csv', csv());

      await expectSuccess(page, 30);
      // 「結果」の見出しの下に出る
      expect((await success(page).boundingBox())!.y).toBeGreaterThan((await resultHeading(page).boundingBox())!.y);
      await expect(success(page)).not.toHaveCSS('color', RED);
      await expect(band(page)).toHaveCount(0);
      await expect(errorTable(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
      // 外したあとに押すと、選んでいない扱いになり、前の結果は残る
      await uploadButton(page).click();
      await expectFileError(page, MSG.noFile);
      await expectSuccess(page, 30);
    });

    test('見出しの行だけのファイルを本物の Server に送ると、0件の成功になる', async ({ page }) => {
      await openScreen(page);

      await upload(page, 'empty.csv', csv());

      await expectSuccess(page, 0);
      await expect(band(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
    });

    for (const [name, content] of [
      ['列名の順が違うファイル', `${HEADER.replace('メーカー,モデル', 'モデル,メーカー')}\r\n`],
      ['列名が足りないファイル', `${HEADER.replace(',備考', '')}\r\n`],
      ['空のファイル', ''],
    ] as const) {
      test(`${name}は、欄の下にサーバーの文が出る（本物の Server）`, async ({ page }) => {
        await openScreen(page);

        await upload(page, 'wrong.csv', content);

        await expectFileError(page, MSG.wrongHeader);
        await expect(fileInput(page)).toHaveValue('');
        await expect(band(page)).toHaveCount(0);
        await expectNoResult(page);
        await expect(page.getByText('入力内容に誤りがあります。')).toHaveCount(0);
      });
    }

    test('行のエラーは、赤字の文と、行番号・管理番号・理由の一覧になる（本物の Server）', async ({ page }) => {
      await openScreen(page);

      // 2行目は管理番号も管理状態も空。3・4行目は同じ管理番号で、頭文字（小文字の a）に合う種別がない
      await upload(
        page,
        'bad.csv',
        csv(line('', 'テスト製作所', ''), line('a001', '', '管理中'), line('a001', '', '管理中')),
      );

      await expect(overall(page)).toBeVisible();
      await expect(overall(page)).toHaveCSS('color', RED);
      await expect(errorTable(page).locator('thead th')).toHaveText(['行番号', '管理番号', '理由']);
      await expect(errorRows(page)).toHaveCount(6);
      // 同じ行に誤りが2つあれば、同じ行番号の行が並ぶ。管理番号が空の行は「―」
      const expected = [
        ['2', '―', MSG.noManagementNo],
        ['2', '―', MSG.noStatus],
        ['3', 'a001', MSG.noCategory],
        ['3', 'a001', MSG.duplicated],
        ['4', 'a001', MSG.noCategory],
        ['4', 'a001', MSG.duplicated],
      ];
      for (const [index, cells] of expected.entries()) {
        await expect(errorRows(page).nth(index).locator('td')).toHaveText(cells);
      }
      await expect(band(page)).toHaveCount(0);
      await expect(success(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
      await expectNoFileError(page);
    });

    test('行のエラーは、返った順に、ページに分けず全部出す。全体の文はサーバーの文をそのまま出す', async ({ page }) => {
      await openScreen(page);
      // 行番号の順でなく返しても、並べ替えない
      const errors: ErrorRow[] = Array.from({ length: 150 }, (_, i) => ({
        field: null,
        row: 151 - i,
        managementNo: `N${i}`,
        message: `${MSG.registered}${i}`,
      }));
      // 画面に決まった文を持たず、サーバーの message をそのまま出すことを確かめるため、違う文を返す
      await mockImport(page, rowErrorReply(errors, 'サーバーが返した文'));

      await upload(page, 'a.csv', csv());

      await expect(page.getByText('サーバーが返した文', { exact: true })).toBeVisible();
      await expect(errorRows(page)).toHaveCount(150);
      await expect(errorRows(page).first().locator('td')).toHaveText(['151', 'N0', `${MSG.registered}0`]);
      await expect(errorRows(page).last().locator('td')).toHaveText(['2', 'N149', `${MSG.registered}149`]);
    });

    test('行のエラーのあとで送り直して成功すると、一覧は消える', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, rowErrorReply([{ field: null, row: 2, message: MSG.noManagementNo }]));
      await upload(page, 'a.csv', csv());
      await expect(errorRows(page)).toHaveCount(1);
      await mockImport(page, successReply(3));

      await upload(page, 'a.csv', csv());

      await expectSuccess(page, 3);
      await expect(errorTable(page)).toHaveCount(0);
      await expect(overall(page)).toHaveCount(0);
    });

    test('400 の file の誤りは、欄の下に出し、前の結果は消え、帯は出さない', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, successReply(1));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, 1);
      await mockImport(page, failReply(400, '入力内容に誤りがあります。', [{ field: 'file', message: MSG.tooLarge }]));

      await upload(page, 'b.csv', csv());

      await expectFileError(page, MSG.tooLarge);
      await expectNoResult(page);
      await expect(band(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
    });

    test('送っている間は、ボタンとファイル欄を押せず、前の結果を消し、1回だけ送る。確認のダイアログは出さない', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, successReply(1));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, 1);
      const wait = held(successReply(2));
      const calls = await mockImport(page, wait.reply);

      await choose(page, 'b.csv', csv());
      // 待たずに2回押しても、1回だけ送る
      await uploadButton(page).dblclick();

      await expect(uploadButton(page)).toBeDisabled();
      await expect(fileInput(page)).toBeDisabled();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expectNoResult(page);
      wait.release();
      await expectSuccess(page, 2);
      await expect(uploadButton(page)).toBeEnabled();
      await expect(fileInput(page)).toBeEnabled();
      expect(calls.count).toBe(1);
    });

    for (const [name, reply, message] of [
      ['400（file でも行でもない）', failReply(400, '入力内容に誤りがあります。'), '入力内容に誤りがあります。'],
      ['403', failReply(403, MSG.forbidden), MSG.forbidden],
      ['503', failReply(503, MSG.busy), MSG.busy],
      ['500', failReply(500, MSG.system), MSG.system],
      ['JSON でない答え', (route: Route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<html></html>' }), MSG.system],
      ['つながらない', (route: Route) => route.abort(), MSG.system],
    ] as const) {
      test(`${name}は、赤の帯に出し、「結果」には何も出さず、選んだファイルを外す`, async ({ page }) => {
        await openScreen(page);
        await mockImport(page, successReply(1));
        await upload(page, 'a.csv', csv());
        await expectSuccess(page, 1);
        await mockImport(page, reply);

        await upload(page, 'b.csv', csv());

        await expect(band(page)).toHaveText(message);
        await expect(band(page)).toHaveAttribute('role', 'alert');
        await expectNoResult(page);
        await expectNoFileError(page);
        await expect(fileInput(page)).toHaveValue('');
        await expect(fileInput(page)).toBeEnabled();
        await expect(uploadButton(page)).toBeEnabled();
      });
    }

    test('もう一度「アップロード」を押すと、前の赤の帯は消える', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, failReply(403, MSG.forbidden));
      await upload(page, 'a.csv', csv());
      await expect(band(page)).toHaveText(MSG.forbidden);

      await uploadButton(page).click();

      await expect(band(page)).toHaveCount(0);
      await expectFileError(page, MSG.noFile);
    });

    test('アップロードが 401 なら、帯を出さずにログイン画面に移る', async ({ page }) => {
      await openScreen(page);
      await mockImport(page, failReply(401, 'ログインしてください。'));

      await upload(page, 'a.csv', csv());

      await expect(page).toHaveURL('/login?redirect=%2Fequipment%2Fimport');
      await expect(page.getByRole('button', { name: 'ログイン', exact: true })).toBeVisible();
      await expect(band(page)).toHaveCount(0);
    });
  });
});

test.describe('S-20 画面の大きさ', () => {
  test('開いた直後、長い列の案内は折り返し、画面全体は横にスクロールしない', async ({ page }) => {
    await openScreen(page);

    const guide = page.getByText(MSG.guide2, { exact: true });
    await expect(guide).toBeVisible();
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    // 切り捨てずに、枠の中に全部の文字が入っている
    expect(await guide.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('区切りのない長い管理番号と理由でも、画面全体は横にスクロールせず、表だけを横にスクロールできる', async ({ page }) => {
    await openScreen(page);
    // 折り返せない文字にして、表が画面の幅に収まらないようにする
    await mockImport(
      page,
      rowErrorReply([{ field: null, row: 2, managementNo: 'W'.repeat(30), message: 'W'.repeat(120) }]),
    );

    await upload(page, 'a.csv', csv());

    await expect(errorRows(page)).toHaveCount(1);
    await expect(overall(page)).toBeVisible();
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    // 切り捨てずに、表だけを横にスクロールできる
    const hidden = await errorTable(page).evaluate((table) => {
      const container = table.parentElement!;
      container.scrollLeft = container.scrollWidth;
      return { width: container.scrollWidth - container.clientWidth, scrolled: container.scrollLeft };
    });
    expect(hidden.width).toBeGreaterThan(0);
    expect(hidden.scrolled).toBeGreaterThan(0);
  });
});
