// management（備品の管理）の API で受け渡す値の型（API設計 4.8、詳細設計 equipment/management/C-01・C-06・S-07 の7章。
// 形は Server の api.equipment.management の返す値と同じ。名前は中身が分かる名前にする。CLAUDE.md 5章の命名規則）

/** 管理状態（管理中・廃棄・不明） */
export type EquipmentStatus = 'MANAGED' | 'DISPOSED' | 'MISSING';

/** 貸出状態（保管中・貸出中） */
export type LoanStatus = 'IN_STOCK' | 'LENT';

/** 備品の1件（C-01 の data.items の1件。C-06 の data も同じ形） */
export type EquipmentSummaryResponse = {
  id: number;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  status: EquipmentStatus;
  loanStatus: LoanStatus;
  /** 貸出中でないときは null */
  borrowerName: string | null;
  /** 最終確認日（未記入なら null） */
  lastConfirmedOn: string | null;
  /** 今月確認済みか（色分けと「確認した」ボタンに使う） */
  confirmedThisMonth: boolean;
};

/** C-01 備品を探す の data */
export type EquipmentListResponse = {
  items: EquipmentSummaryResponse[];
  page: number;
  size: number;
  totalCount: number;
  /** 0件なら 0 */
  totalPages: number;
};

/** K-01 種別の一覧の1件のうち、この画面が使う2項目（使っている備品の数・version は使わない） */
export type CategoryOptionResponse = {
  id: number;
  name: string;
};
