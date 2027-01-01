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

/** C-02 の loans の1件（貸出履歴。新しい順に最大5件。詳細設計 S-08 の7章） */
export type LoanHistoryResponse = {
  id: number;
  borrowerName: string;
  lentOn: string;
  dueOn: string | null;
  /** 返却していなければ null */
  returnedOn: string | null;
  memo: string | null;
};

/** C-02 備品1件の data（loans は S-08 の貸出履歴。詳細設計 S-08 の7章） */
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
  /** 貸出履歴。新しい順に最大5件（返却日が空の1件があれば先頭） */
  loans: LoanHistoryResponse[];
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

/** C-07 貸出を登録する の本文（詳細設計 S-08 の7章） */
export type EquipmentLoanRequest = {
  userId: number;
  /** 2026-12-01 の形 */
  lentOn: string;
  /** 2026-12-20 の形。なければ null */
  dueOn: string | null;
};

/** C-08 返却を登録する の本文 */
export type EquipmentReturnRequest = {
  /** 2026-12-10 の形 */
  returnedOn: string;
  /** 前後の空白を取り除いた文字。なければ null */
  memo: string | null;
};

/** C-07・C-08 が返す貸出履歴の1件 */
export type EquipmentLoanResponse = {
  id: number;
  equipmentId: number;
  managementNo: string;
  userId: number;
  borrowerName: string;
  lentOn: string;
  dueOn: string | null;
  returnedOn: string | null;
  memo: string | null;
};

/** G-07 借用者の候補の1件 */
export type UserOptionResponse = {
  id: number;
  name: string;
  email: string;
};

/** C-05 の警告の data（削除はしていない。messages の文を、すべて出す） */
export type DeleteWarningResponse = {
  warning: true;
  messages: string[];
};

/** D-01 貸出履歴を探す の items の1件（詳細設計 S-10 の7章） */
export type LoanHistoryItemResponse = {
  id: number;
  equipmentId: number;
  /** 削除済みの備品の履歴か */
  equipmentDeleted: boolean;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  userId: number;
  borrowerName: string;
  lentOn: string;
  dueOn: string | null;
  /** 貸出中なら null */
  returnedOn: string | null;
  memo: string | null;
  /** 返却予定日を過ぎても返却されていないか */
  overdue: boolean;
  /** 登録した人（SELF＝借用者本人、ADMIN＝総務） */
  registeredBy: 'SELF' | 'ADMIN';
  /** D-02 に送り返す番号（楽観ロック） */
  version: number;
};

/** D-01 貸出履歴を探す の data */
export type LoanHistoryListResponse = {
  items: LoanHistoryItemResponse[];
  page: number;
  size: number;
  totalCount: number;
  /** 0件なら 0 */
  totalPages: number;
};

/** D-02 貸出履歴を直す の本文。全部の項目を送って置き換える（空の項目は null で送る。空の文字は送らない） */
export type LoanHistoryUpdateRequest = {
  userId: number;
  /** 2026-12-01 の形 */
  lentOn: string;
  dueOn: string | null;
  returnedOn: string | null;
  /** 前後の空白を取り除いた文字。なければ null */
  memo: string | null;
  version: number;
};

/** D-02 が返す、直した貸出履歴の1件（C-07・C-08 と同じ形。version は含まない） */
export type LoanHistoryUpdateResponse = EquipmentLoanResponse;

/** E-02 確認日の CSV 取り込みの結果（詳細設計 E-02 の3章） */
export type ConfirmationUploadResponse = {
  /** 最終確認日を更新した件数 */
  updatedCount: number;
  /** 確認日が空だった件数 */
  blankCount: number;
  /** 古い日付だったので更新しなかった件数 */
  olderCount: number;
};

/** I-02 備品のCSVを取り込む：返す値（詳細設計 I-02 の3章） */
export type EquipmentImportResponse = {
  /** 登録した件数 */
  createdCount: number;
};

/** I-03 今貸出中の情報のCSVを取り込む：返す値（詳細設計 I-03 の3章） */
export type LoanImportResponse = {
  /** 登録した件数 */
  createdCount: number;
};
