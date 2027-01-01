// reminder（催促の記録）の API の呼び出し（詳細設計 equipment/reminder/S-12_催促履歴.md の7章）
import { apiGet } from '../../../common/api/client';
import { toSearchParams, type ReminderLogConditions } from './components/reminderConditions';
import type { ReminderLogListResponse, ReminderRunLatestResponse } from './types';

/** E-03 直近の催促の結果。まだ1度も催促していなければ null */
export function getLatestReminderRun(): Promise<ReminderRunLatestResponse | null> {
  return apiGet<ReminderRunLatestResponse | null>('/api/reminder-runs/latest');
}

/** E-04 催促の宛先ごとの記録を探す（探す条件で絞り込んだ、1ページ分。新しい順） */
export function getReminderLogs(conditions: ReminderLogConditions): Promise<ReminderLogListResponse> {
  const query = toSearchParams(conditions).toString();
  return apiGet<ReminderLogListResponse>(query === '' ? '/api/reminder-logs' : `/api/reminder-logs?${query}`);
}
