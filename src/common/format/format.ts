// 日付と空の値の表示の形（画面設計 1.3、詳細設計 common.md 11.2）

/** 空の値のときに出す文字 */
export const EMPTY = '―';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/**
 * APIの日付（"2026-11-02"）か日時（"2026-11-25T09:00:00+09:00"）の、日付の部分を取り出す。
 * サーバーはいつも日本時間で返すので、先頭の10文字が日本の日付になる（API設計 2.1）。
 */
function parts(value: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) {
    return null;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** 2026/11/02 の形。値がなければ「―」 */
export function formatDate(value: string | null | undefined): string {
  const p = value ? parts(value) : null;
  if (!p) {
    return EMPTY;
  }
  const [y, m, d] = p;
  return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}

/** 2026/11/02（月）の形。値がなければ「―」 */
export function formatDateWithWeekday(value: string | null | undefined): string {
  const p = value ? parts(value) : null;
  if (!p) {
    return EMPTY;
  }
  const [y, m, d] = p;
  // 曜日だけを求める。時差の影響を受けないよう、UTC の日付として計算する
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${formatDate(value)}（${weekday}）`;
}

/** 値がなければ「―」、あればそのまま */
export function orDash(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return EMPTY;
  }
  return String(value);
}

/**
 * 日本時間の今日の日付を「2026-11-25」の形で返す。ブラウザの時計から求める（入力欄の日付の入力チェックに使う）。
 * サーバーの今日と違うことがある。そのときは、サーバーの答え（400）を入力欄の下に出す
 * （詳細設計 common.md 11.2、ZPOP-460。もとは S-06 の mine/components/borrowDate.ts）
 */
export function todayInJapanIso(now: Date = new Date()): string {
  const japan = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return japan.toISOString().slice(0, 10);
}

/** 日付の入力欄（type="date"）の max に入れる、いちばん後ろの日。年を4桁に限る（詳細設計 common.md 11.2） */
export const DATE_INPUT_MAX = '9999-12-31';

/** 実在する日付で、年が4桁の `YYYY-MM-DD` か（2026-13-40 などは false） */
export function isRealIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // 年が 0〜99 でも、そのままの年として扱う（Date.UTC は 0〜99 を 1900 年代にするため）
  const date = new Date(Date.UTC(2000, m - 1, d));
  date.setUTCFullYear(y);
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
