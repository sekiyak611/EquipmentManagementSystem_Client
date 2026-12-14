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

/** K-01 種別の一覧の1件のうち、画面が使う3項目（使っている備品の数・version は使わない）。initial は、S-09 の種別の自動選択に使う */
export type CategoryOptionResponse = {
  id: number;
  name: string;
  /** 頭文字（半角の英大文字1文字）。ない種別は null */
  initial: string | null;
};

/** C-02 備品1件の data（loans は S-09 では使わないので書かない。S-08 の詳細設計で足す。詳細設計 S-09 の7章） */
export type EquipmentDetailResponse = {
  id: number;
  managementNo: string;
  categoryId: number;
  categoryName: string;
  maker: string | null;
  model: string | null;
  serialNo: string | null;
  size: string | null;
  resolution: string | null;
  /** あり＝true、なし＝false、未設定＝null */
  heightAdjustable: boolean | null;
  pivot: boolean | null;
  purchasedOn: string | null;
  warrantyUntil: string | null;
  warrantyExpired: boolean;
  status: EquipmentStatus;
  disposedOn: string | null;
  lastConfirmedOn: string | null;
  confirmedThisMonth: boolean;
  note: string | null;
  loanStatus: LoanStatus;
  borrowerName: string | null;
  /** C-04 に送り返す番号（楽観ロック） */
  version: number;
};

/** C-03 備品を登録する の本文（詳細設計 S-09 の7章）。管理状態・最終確認日・廃棄日は送らない */
export type EquipmentCreateRequest = {
  managementNo: string;
  categoryId: number;
  maker: string | null;
  model: string | null;
  serialNo: string | null;
  size: string | null;
  resolution: string | null;
  heightAdjustable: boolean | null;
  pivot: boolean | null;
  purchasedOn: string | null;
  warrantyUntil: string | null;
  note: string | null;
};

/** C-04 備品を変える の本文。変えられる項目をすべて送り直す（送らなかった任意の項目は空になる）。管理番号・最終確認日は送らない */
export type EquipmentUpdateRequest = Omit<EquipmentCreateRequest, 'managementNo'> & {
  status: EquipmentStatus;
  /** status が DISPOSED のときだけ値、それ以外は null */
  disposedOn: string | null;
  version: number;
};
