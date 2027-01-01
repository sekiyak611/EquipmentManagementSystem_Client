// S-12 催促履歴の、日時の表示の形と画面の文（詳細設計 equipment/reminder/S-12_催促履歴.md の3章・9章）
import { formatDate, formatDateWithWeekday } from '../../../../common/format/format';
import type { ReminderResult, ReminderRunLatestResponse } from '../types';

export const NO_RUN_MESSAGE = 'まだ催促を送っていません';
export const UNFINISHED_MESSAGE = '（送信中か、途中で止まっています）';
export const SENT_RANGE_MESSAGE = '送った日の終わりは、始まり以降の日付を入力してください';

/** 一覧の「結果」の表示名 */
export const RESULT_LABEL: Record<ReminderResult, string> = {
  SUCCESS: '成功',
  FAILURE: '失敗',
};

/** 日時（"2026-11-25T09:00:00+09:00"。日本時間）の時刻を「9:00」の形にする。時は先頭の0なし、分は2桁 */
function timeText(value: string): string {
  const match = /T(\d{2}):(\d{2})/.exec(value);
  return match ? `${Number(match[1])}:${match[2]}` : '';
}

/** 一覧の「送った日時」（2026/11/25 9:00） */
export function sentAtText(value: string): string {
  return `${formatDate(value)} ${timeText(value)}`;
}

/** 直近の催促の結果の文（画面設計 15章の例の形）。終わっていなければ、後ろに文を続ける */
export function latestRunText(run: ReminderRunLatestResponse): string {
  const summary = `${formatDateWithWeekday(run.startedAt)}${timeText(run.startedAt)}　送った人 ${run.totalCount}人（成功 ${run.successCount}人・失敗 ${run.failureCount}人）`;
  return run.finishedAt === null ? `${summary}${UNFINISHED_MESSAGE}` : summary;
}
