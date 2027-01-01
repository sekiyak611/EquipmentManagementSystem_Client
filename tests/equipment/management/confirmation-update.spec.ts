// S-11 最終確認日の一括更新の画面のテスト（画面設計 14章、詳細設計 equipment/management/S-11_最終確認日の一括更新.md、テスト方針 5章）。
// 期待する結果は、実装ではなく、画面設計 14章と S-11 の詳細設計（3章の項目、4章の入力チェック、5章の操作、6章の状態、
// 7章の API、8章の移り方、9章のメッセージ、10章の判断）から決めた。
//
// 画面の大きさ：S-11 は PC だけの画面（画面一覧 7章）なので、動きのテストは PC の大きさだけで動かす。
// 詳細設計 2.3 の「スマートフォンで開いても、画面全体は横にスクロールさせない」は、「画面の大きさ」の組で、両方の大きさで確かめる。
//
// 本物の Server で確かめるもの（どれもデータベースを書き換えない）：ログイン、権限項目、E-01 のダウンロード、
// E-02 の「テンプレートの形と違う」「行のエラー」「見出しだけのファイル」。
// 件数が 0 でない成功と、そのほかの失敗は、page.route で E-02 を差し替える。
// 本物の備品の最終確認日を書き換えると、ほかのテストの前提（データ）が崩れるため。Server 側の動きは、E-01・E-02 の Server のテストが確かめている。
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { loginAs } from '../../support/login';

// ---- 画面設計 14章・メッセージ一覧の文（一字も変えずに写したもの） ----
const MSG = {
  noFile: 'ファイルを選んでください',
  notCsv: 'CSVファイルを選んでください',
  tooLarge: 'ファイルが大きすぎます（1MBまで）',
  wrongHeader: 'テンプレートの形と違います。テンプレートをダウンロードして使ってください',
  rowErrors: 'エラーがあったため、更新していません。直してからもう一度アップロードしてください。',
  notFoundNo: '管理番号が見つかりません',
  forbidden: 'この操作を行う権限がありません。',
  busy: 'ただいま操作が重なっています。時間をおいて、もう一度お試しください。',
  system: '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。',
  updated: (n: number) => `${n}件の最終確認日を更新しました。`,
  blank: (n: number) => `確認日が空：${n}件`,
  older: (n: number) => `古い日付のため更新しなかった：${n}件`,
  pageForbidden: 'このページを見る権限がありません。',
};

/** E-01 のテンプレートの1行目（E-02 の6.1） */
const HEADER = '管理番号,種別,メーカー,モデル,前回の最終確認日,確認日';
/** ファイルの大きさの上限（1MB。ちょうどは通る） */
const MAX_BYTES = 1_048_576;

const UPLOAD_API = '**/api/confirmation-csv';
const TEMPLATE_API = '**/api/confirmation-csv/template';

type ErrorRow = { field: null; row: number; managementNo?: string; message: string };
type Counts = { updatedCount: number; blankCount: number; olderCount: number };

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: '最終確認日の一括更新' });
const fileInput = (page: Page) => page.getByLabel('ファイル', { exact: true });
const downloadButton = (page: Page) => page.getByRole('button', { name: 'テンプレートをダウンロード', exact: true });
const uploadButton = (page: Page) => page.getByRole('button', { name: 'アップロード', exact: true });
const success = (page: Page) => page.getByTestId('confirmation-success');
const errorTable = (page: Page) => page.getByTestId('confirmation-errors');
const errorRows = (page: Page) => page.getByTestId('confirmation-error-row');
const band = (page: Page) => page.getByTestId('message-bar');

/** 総務でログインして、S-11 を開く */
async function openScreen(page: Page): Promise<void> {
  await loginAs(page, 'soumu');
  await page.goto('/equipment/confirm');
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

/** テンプレートと同じ1行目に、行を足した CSV */
const csv = (...rows: string[]) => `\uFEFF${[HEADER, ...rows].join('\r\n')}\r\n`;

const successReply = (counts: Counts) => (route: Route) =>
  route.fulfill({ json: { status: 200, message: null, data: counts, errors: [] } });

const failReply = (status: number, message: string, errors: unknown[] = []) => (route: Route) =>
  route.fulfill({ status, json: { status, message, errors } });

/** E-02 を差し替え、呼ばれた回数を数える */
async function mockUpload(page: Page, reply: (route: Route) => Promise<void>): Promise<{ count: number }> {
  const calls = { count: 0 };
  await page.unroute(UPLOAD_API);
  await page.route(UPLOAD_API, async (route) => {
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

/** 画面から E-01・E-02 が呼ばれた記録 */
function watchCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/confirmation-csv')) {
      calls.push(request.method());
    }
  });
  return calls;
}

async function expectSuccess(page: Page, counts: Counts): Promise<void> {
  await expect(success(page).locator('p')).toHaveText([
    MSG.updated(counts.updatedCount),
    MSG.blank(counts.blankCount),
    MSG.older(counts.olderCount),
  ]);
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

/** 401 は、帯を出さずにログイン画面に移る（画面設計 1.2・1.4） */
async function expectMovedToLoginWithoutBand(page: Page): Promise<void> {
  await expect(page).toHaveURL('/login?redirect=%2Fequipment%2Fconfirm');
  await expect(page.getByRole('button', { name: 'ログイン', exact: true })).toBeVisible();
  await expect(band(page)).toHaveCount(0);
}

/** 日本時間の今日（yyyyMMdd） */
const todayInJapan = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).replaceAll('-', '');

test.describe('S-11 最終確認日の一括更新', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc', 'S-11 は PC だけの画面（画面一覧 7章）。狭い画面の見え方は「画面の大きさ」の組で確かめる');
  });

  test.describe('表示・移り方・権限', () => {
    test('メニューの「貸出履歴」の後ろ・「種別管理」の前から開き、開いただけでは API を呼ばない', async ({ page }) => {
      const calls = watchCalls(page);
      await loginAs(page, 'soumu');
      const links = page.getByTestId('header-menu').getByRole('link');
      await expect(links.filter({ hasText: '最終確認日の一括更新' })).toBeVisible();
      const names = await links.allInnerTexts();
      const at = names.indexOf('最終確認日の一括更新');
      expect(names[at - 1]).toBe('貸出履歴');
      expect(names[at + 1]).toBe('催促履歴');
      expect(names[at + 2]).toBe('種別管理');

      await links.filter({ hasText: '最終確認日の一括更新' }).click();

      await expect(page).toHaveURL('/equipment/confirm');
      await expect(heading(page)).toBeVisible();
      await expect(page.getByRole('heading', { level: 2 })).toHaveText([
        '1. テンプレートをダウンロード',
        '2. 確認日を入れたファイルをアップロード',
        '3. 結果',
      ]);
      await expect(downloadButton(page)).toBeEnabled();
      await expect(uploadButton(page)).toBeEnabled();
      await expect(fileInput(page)).toHaveAttribute('type', 'file');
      await expect(fileInput(page)).toHaveAttribute('accept', '.csv');
      await expectNoFileError(page);
      // 「3. 結果」は見出しだけ
      await expect(success(page)).toHaveCount(0);
      await expect(errorTable(page)).toHaveCount(0);
      await expect(page.getByText(MSG.rowErrors)).toHaveCount(0);
      await expect(band(page)).toHaveCount(0);
      expect(calls).toEqual([]);
    });

    test('CONFIRM_CSV を持たない人には、メニューに出ず、開くと権限がない画面になり、API を呼ばない', async ({ page }) => {
      const calls = watchCalls(page);
      await loginAs(page, 'ippan');
      await expect(page.getByTestId('header-menu').getByRole('link', { name: '最終確認日の一括更新' })).toHaveCount(0);

      await page.goto('/equipment/confirm');

      await expect(page.getByText(MSG.pageForbidden)).toBeVisible();
      await expect(heading(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveCount(0);
      expect(calls).toEqual([]);
      await page.getByRole('link', { name: '最初の画面へ' }).click();
      await expect(page).toHaveURL('/my-equipment');
    });

    test('ログインしていなければ、ログイン画面に移る', async ({ page }) => {
      await page.goto('/equipment/confirm');
      await expect(page).toHaveURL('/login?redirect=%2Fequipment%2Fconfirm');
    });

    test('ほかの画面に移ってから戻ると、選んだファイルと結果は残らない', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, successReply({ updatedCount: 1, blankCount: 0, olderCount: 0 }));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, { updatedCount: 1, blankCount: 0, olderCount: 0 });
      await choose(page, 'b.csv', csv());

      const links = page.getByTestId('header-menu').getByRole('link');
      await links.filter({ hasText: '備品一覧' }).click();
      await expect(page).toHaveURL('/equipment');
      await links.filter({ hasText: '最終確認日の一括更新' }).click();

      await expect(heading(page)).toBeVisible();
      await expect(success(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
    });
  });

  test.describe('テンプレートのダウンロード', () => {
    test('「確認用テンプレート_今日.csv」が、BOM と列名の付いた中身のまま保存され、文は出ない', async ({ page }) => {
      await openScreen(page);
      const before = todayInJapan();

      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton(page).click()]);

      // 日付の変わり目をまたいでも通るように、前後の今日のどちらかとする
      expect([`確認用テンプレート_${before}.csv`, `確認用テンプレート_${todayInJapan()}.csv`]).toContain(
        download.suggestedFilename(),
      );
      const bytes = readFileSync(await download.path());
      expect(bytes.subarray(0, 3).toString('hex')).toBe('efbbbf');
      expect(bytes.subarray(3).toString('utf-8').split('\r\n')[0]).toBe(HEADER);
      await expect(downloadButton(page)).toBeEnabled();
      await expect(band(page)).toHaveCount(0);
      await expect(success(page)).toHaveCount(0);
    });

    test('ダウンロードしている間はボタンを押せず、1回だけ呼ぶ', async ({ page }) => {
      await openScreen(page);
      let count = 0;
      const wait = held((route) => route.continue());
      await page.route(TEMPLATE_API, async (route) => {
        count += 1;
        await wait.reply(route);
      });

      await downloadButton(page).click();

      await expect(downloadButton(page)).toBeDisabled();
      await downloadButton(page).click({ force: true });
      const downloaded = page.waitForEvent('download');
      wait.release();
      await downloaded;
      await expect(downloadButton(page)).toBeEnabled();
      expect(count).toBe(1);
    });

    for (const [name, reply, message] of [
      ['403', failReply(403, MSG.forbidden), MSG.forbidden],
      ['500', failReply(500, MSG.system), MSG.system],
      ['つながらない', (route: Route) => route.abort(), MSG.system],
    ] as const) {
      test(`ダウンロードの失敗（${name}）は、赤の帯に出る`, async ({ page }) => {
        await openScreen(page);
        await page.route(TEMPLATE_API, reply);

        await downloadButton(page).click();

        await expect(band(page)).toHaveText(message);
        await expect(band(page)).toHaveAttribute('role', 'alert');
        await expect(downloadButton(page)).toBeEnabled();
      });
    }

    test('ダウンロードが 401 なら、ログイン画面に移る', async ({ page }) => {
      await openScreen(page);
      await page.route(TEMPLATE_API, failReply(401, 'ログインしてください。'));

      await downloadButton(page).click();

      await expectMovedToLoginWithoutBand(page);
    });

    test('返ってきたファイル名で保存する（画面で名前を組み立てない）', async ({ page }) => {
      await openScreen(page);
      await page.route(TEMPLATE_API, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'text/csv;charset=UTF-8',
          headers: { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent('別の名前.csv')}` },
          body: csv(),
        }),
      );

      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton(page).click()]);

      expect(download.suggestedFilename()).toBe('別の名前.csv');
    });

    test('もう一度ダウンロードを押すと、前の赤の帯は消える', async ({ page }) => {
      await openScreen(page);
      await page.route(TEMPLATE_API, failReply(403, MSG.forbidden));
      await downloadButton(page).click();
      await expect(band(page)).toHaveText(MSG.forbidden);
      await page.unroute(TEMPLATE_API);

      await Promise.all([page.waitForEvent('download'), downloadButton(page).click()]);

      await expect(band(page)).toHaveCount(0);
    });

    test('「アップロード」を押すと、前の赤の帯は消える', async ({ page }) => {
      await openScreen(page);
      await page.route(TEMPLATE_API, failReply(403, MSG.forbidden));
      await downloadButton(page).click();
      await expect(band(page)).toHaveText(MSG.forbidden);

      await uploadButton(page).click();

      await expect(band(page)).toHaveCount(0);
      await expectFileError(page, MSG.noFile);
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
        const calls = await mockUpload(page, successReply({ updatedCount: 0, blankCount: 0, olderCount: 0 }));
        if (fileName !== null) {
          await choose(page, fileName, content);
        }

        await uploadButton(page).click();

        await expectFileError(page, message);
        await expect(success(page)).toHaveCount(0);
        await expect(band(page)).toHaveCount(0);
        expect(calls.count).toBe(0);
        // まだ送っていないので、選んだファイルは外さない
        await expect(fileInput(page)).toHaveValue(fileName === null ? '' : new RegExp(`${fileName}$`));
      });
    }

    test('ファイルを選んだあとで選択をなくして押すと、「ファイルを選んでください」になり、API を呼ばない', async ({ page }) => {
      await openScreen(page);
      const calls = await mockUpload(page, successReply({ updatedCount: 0, blankCount: 0, olderCount: 0 }));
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
        const calls = await mockUpload(page, successReply({ updatedCount: 0, blankCount: 0, olderCount: 0 }));

        await upload(page, fileName, content);

        await expectSuccess(page, { updatedCount: 0, blankCount: 0, olderCount: 0 });
        await expectNoFileError(page);
        expect(calls.count).toBe(1);
      });
    }

    test('ファイルを選び直すと欄の下の文は消え、画面のチェックの誤りでは前の結果を残す', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, successReply({ updatedCount: 2, blankCount: 1, olderCount: 1 }));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, { updatedCount: 2, blankCount: 1, olderCount: 1 });

      await upload(page, 'a.txt', 'x');
      await expectFileError(page, MSG.notCsv);
      await expectSuccess(page, { updatedCount: 2, blankCount: 1, olderCount: 1 });

      await choose(page, 'b.csv', csv());
      await expectNoFileError(page);
      await expectSuccess(page, { updatedCount: 2, blankCount: 1, olderCount: 1 });
    });

    test('行のエラーの一覧は、ファイルを選び直しても、画面のチェックの誤りでも残る', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, failReply(400, MSG.rowErrors, [{ field: null, row: 2, managementNo: 'A001', message: MSG.notFoundNo }]));
      await upload(page, 'a.csv', csv());
      await expect(errorRows(page)).toHaveCount(1);

      await upload(page, 'a.txt', 'x');
      await expectFileError(page, MSG.notCsv);
      await choose(page, 'b.csv', csv());
      await expectNoFileError(page);

      await expect(page.getByText(MSG.rowErrors)).toBeVisible();
      await expect(errorRows(page)).toHaveCount(1);
    });
  });

  test.describe('アップロード', () => {
    test('選んだファイルを file の項目で、CSRF の合言葉を付けて送る', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, successReply({ updatedCount: 0, blankCount: 0, olderCount: 0 }));
      await choose(page, 'confirm.csv', csv('A001,,,,,2026/12/01'));

      const [request] = await Promise.all([page.waitForRequest(UPLOAD_API), uploadButton(page).click()]);

      expect(request.method()).toBe('POST');
      const headers = await request.allHeaders();
      expect(headers['x-xsrf-token']).toBeTruthy();
      expect(headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
      expect(request.postData()).toContain('name="file"; filename="confirm.csv"');
    });

    test('成功すると、件数の3つを「3. 結果」に出し、帯は出さず、選んだファイルを外す', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, successReply({ updatedCount: 12, blankCount: 5, olderCount: 2 }));

      await upload(page, 'a.csv', csv());

      await expectSuccess(page, { updatedCount: 12, blankCount: 5, olderCount: 2 });
      await expect(band(page)).toHaveCount(0);
      await expect(errorTable(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
      // 外したあとに押すと、選んでいない扱いになり、前の結果は残る
      await uploadButton(page).click();
      await expectFileError(page, MSG.noFile);
      await expectSuccess(page, { updatedCount: 12, blankCount: 5, olderCount: 2 });
    });

    test('見出しの行だけのファイルを本物の Server に送ると、3つとも 0 件の成功になる', async ({ page }) => {
      await openScreen(page);

      await upload(page, 'empty.csv', csv());

      await expectSuccess(page, { updatedCount: 0, blankCount: 0, olderCount: 0 });
    });

    test('1行目がテンプレートと違うファイルは、欄の下にサーバーの文が出る（本物の Server）', async ({ page }) => {
      await openScreen(page);

      await upload(page, 'wrong.csv', 'a,b\r\n1,2\r\n');

      await expectFileError(page, MSG.wrongHeader);
      await expect(fileInput(page)).toHaveValue('');
      await expect(band(page)).toHaveCount(0);
      await expect(success(page)).toHaveCount(0);
      await expect(errorTable(page)).toHaveCount(0);
      await expect(page.getByText('入力内容に誤りがあります。')).toHaveCount(0);
    });

    test('行のエラーは、赤字の文と、行番号・管理番号・理由の一覧になる。管理番号が空なら「―」（本物の Server）', async ({ page }) => {
      await openScreen(page);

      await upload(page, 'bad.csv', csv('ZZZ998,,,,,2026/12/01', ',,,,,2026/12/01'));

      await expect(page.getByText(MSG.rowErrors)).toBeVisible();
      // MUI の error の色
      await expect(page.getByText(MSG.rowErrors)).toHaveCSS('color', 'rgb(211, 47, 47)');
      await expect(errorTable(page).locator('thead th')).toHaveText(['行番号', '管理番号', '理由']);
      await expect(errorRows(page)).toHaveCount(2);
      await expect(errorRows(page).nth(0).locator('td')).toHaveText(['2', 'ZZZ998', MSG.notFoundNo]);
      await expect(errorRows(page).nth(1).locator('td')).toHaveText(['3', '―', MSG.notFoundNo]);
      await expect(band(page)).toHaveCount(0);
      await expect(success(page)).toHaveCount(0);
      await expect(fileInput(page)).toHaveValue('');
      await expectNoFileError(page);
    });

    test('行のエラーは、返った順に、ページに分けず全部出す', async ({ page }) => {
      await openScreen(page);
      // 行番号の順でなく返しても、並べ替えない
      const errors: ErrorRow[] = Array.from({ length: 150 }, (_, i) => ({
        field: null,
        row: 151 - i,
        managementNo: `N${i}`,
        message: MSG.notFoundNo,
      }));
      // 画面に決まった文を持たず、サーバーの message をそのまま出すことを確かめるため、違う文を返す
      await mockUpload(page, failReply(400, 'サーバーが返した文', errors));

      await upload(page, 'a.csv', csv());

      await expect(page.getByText('サーバーが返した文', { exact: true })).toBeVisible();
      await expect(errorRows(page)).toHaveCount(150);
      await expect(errorRows(page).first().locator('td')).toHaveText(['151', 'N0', MSG.notFoundNo]);
      await expect(errorRows(page).last().locator('td')).toHaveText(['2', 'N149', MSG.notFoundNo]);
    });

    test('送っている間は、ボタンとファイル欄を押せず、前の結果を消し、1回だけ送る', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, successReply({ updatedCount: 1, blankCount: 0, olderCount: 0 }));
      await upload(page, 'a.csv', csv());
      await expectSuccess(page, { updatedCount: 1, blankCount: 0, olderCount: 0 });
      const wait = held(successReply({ updatedCount: 2, blankCount: 0, olderCount: 0 }));
      const calls = await mockUpload(page, wait.reply);

      await upload(page, 'b.csv', csv());

      await expect(uploadButton(page)).toBeDisabled();
      await expect(fileInput(page)).toBeDisabled();
      await expect(success(page)).toHaveCount(0);
      await uploadButton(page).click({ force: true });
      wait.release();
      await expectSuccess(page, { updatedCount: 2, blankCount: 0, olderCount: 0 });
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
      test(`${name}は、赤の帯に出し、「3. 結果」には何も出さず、選んだファイルを外す`, async ({ page }) => {
        await openScreen(page);
        await mockUpload(page, successReply({ updatedCount: 1, blankCount: 0, olderCount: 0 }));
        await upload(page, 'a.csv', csv());
        await expectSuccess(page, { updatedCount: 1, blankCount: 0, olderCount: 0 });
        await mockUpload(page, reply);

        await upload(page, 'b.csv', csv());

        await expect(band(page)).toHaveText(message);
        await expect(band(page)).toHaveAttribute('role', 'alert');
        await expect(success(page)).toHaveCount(0);
        await expect(errorTable(page)).toHaveCount(0);
        await expectNoFileError(page);
        await expect(fileInput(page)).toHaveValue('');
        await expect(uploadButton(page)).toBeEnabled();
      });
    }

    test('アップロードが 401 なら、ログイン画面に移る', async ({ page }) => {
      await openScreen(page);
      await mockUpload(page, failReply(401, 'ログインしてください。'));

      await upload(page, 'a.csv', csv());

      await expectMovedToLoginWithoutBand(page);
    });
  });
});

test.describe('S-11 画面の大きさ', () => {
  test('長い理由のエラーの一覧でも、画面全体は横にスクロールしない', async ({ page }) => {
    await openScreen(page);
    const errors: ErrorRow[] = [
      {
        field: null,
        row: 2,
        managementNo: 'W'.repeat(30),
        message: '不明の備品です。見つかった場合は、備品の編集で管理状態を管理中に戻してください',
      },
    ];
    await mockUpload(page, failReply(400, MSG.rowErrors, errors));

    await upload(page, 'a.csv', csv());

    await expect(errorRows(page)).toHaveCount(1);
    // スマートフォンでは、はみ出すと window.innerWidth も広がるので、clientWidth と比べる
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (test.info().project.name === 'smartphone') {
      // 表は、切り捨てずに、表だけを横にスクロールできる
      const hidden = await errorTable(page).evaluate((table) => {
        const container = table.parentElement!;
        container.scrollLeft = container.scrollWidth;
        return { width: container.scrollWidth - container.clientWidth, scrolled: container.scrollLeft };
      });
      expect(hidden.width).toBeGreaterThan(0);
      expect(hidden.scrolled).toBeGreaterThan(0);
    }
  });
});
