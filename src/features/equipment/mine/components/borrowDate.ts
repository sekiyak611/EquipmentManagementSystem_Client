// S-06 だけで使う、日本時間の今日の日付（詳細設計 equipment/mine/S-06_備品を借りる.md 4章・10章 No.11）

/**
 * 日本時間の今日の日付を「2026-11-25」の形で返す。ブラウザの時計から求める（返却予定日の入力チェックに使う）。
 * サーバーの今日と違うことがある。そのときは、サーバーの答え（400）を入力欄の下に出す
 */
export function todayInJapanIso(now: Date = new Date()): string {
  const japan = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return japan.toISOString().slice(0, 10);
}
