// reminder（催促の記録）の API で受け渡す値の型（詳細設計 equipment/reminder/E-03・E-04 の3章、S-12 の7章）。
// 形は Server の api.equipment.reminder の返す値と同じ。日時は "2026-11-25T09:00:00+09:00" の形（API設計 2.1）

/** E-03 直近の催促の結果 の data。記録がまだ1件もないときは、data 全体が null */
export type ReminderRunLatestResponse = {
  /** 催促を始めた日時 */
  startedAt: string;
  /** 催促を終えた日時。送っている途中か、途中で止まったときは null */
  finishedAt: string | null;
  totalCount: number;
  successCount: number;
  failureCount: number;
};

export type ReminderResult = 'SUCCESS' | 'FAILURE';

/** 宛先ごとの記録の1件（E-04 の data.items の1件） */
export type ReminderLogItemResponse = {
  id: number;
  sentAt: string;
  recipientName: string;
  /** 対象の備品の管理番号（管理番号の順） */
  managementNos: string[];
  result: ReminderResult;
  /** 成功したときは null */
  failureReason: string | null;
};

/** E-04 催促の宛先ごとの記録を探す の data */
export type ReminderLogListResponse = {
  items: ReminderLogItemResponse[];
  page: number;
  size: number;
  totalCount: number;
  totalPages: number;
};
