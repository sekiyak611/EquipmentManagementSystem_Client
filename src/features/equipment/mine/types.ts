// mine（自分の備品）の API で受け渡す値の型（詳細設計 equipment/mine/S-05_自分の備品.md 7章。B-01 の3章と同じ形）

/** 借りている備品の1件（B-01） */
export type MyLoanItemResponse = {
  loanId: number;
  equipmentId: number;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  /** 貸出日（"2026-10-01"） */
  lentOn: string;
  /** 返却予定日。なければ null */
  dueOn: string | null;
  /** 返却予定日を過ぎているか */
  overdue: boolean;
  /** 最終確認日。未記入なら null */
  lastConfirmedOn: string | null;
  /** 今月確認済みか */
  confirmedThisMonth: boolean;
};

/** 自分の備品の一覧と今月の確認の案内。B-01・B-03・B-04 が同じ形で返す */
export type MyLoansResponse = {
  /** 今月まだ確認していない備品の数 */
  unconfirmedCount: number;
  /** 今月の催促の日時（日本時間。"2026-11-25T09:00:00+09:00"） */
  reminderAt: string;
  /** 今月の催促の日時を過ぎたか */
  reminderPassed: boolean;
  items: MyLoanItemResponse[];
};

/** B-04 に送る値 */
export type ConfirmRequest = {
  equipmentIds: number[];
};

/** B-03 に送る値 */
export type ReturnRequest = {
  memo: string | null;
};

// ここから S-06 備品を借りる（詳細設計 equipment/mine/S-06_備品を借りる.md 7章）

/** 借りられる備品の1件（B-05 の items の1件） */
export type AvailableEquipmentItemResponse = {
  equipmentId: number;
  managementNo: string;
  categoryName: string;
  maker: string | null;
  model: string | null;
  /** サイズ（例：24.1インチ）。「仕様」の表示に使う */
  size: string | null;
  /** 解像度（例：1920×1200）。同上 */
  resolution: string | null;
  /** 昇降。true＝あり、false＝なし、null＝未設定 */
  heightAdjustable: boolean | null;
  /** ピボット。true＝あり、false＝なし、null＝未設定 */
  pivot: boolean | null;
};

/** 借りられる備品を探した結果（B-05。1ページ分） */
export type AvailableEquipmentListResponse = {
  items: AvailableEquipmentItemResponse[];
  page: number;
  size: number;
  totalCount: number;
  totalPages: number;
};

/** B-02 に送る値（貸出日・借用者は送らない。サーバーが決める） */
export type LoanCreateRequest = {
  equipmentId: number;
  /** 返却予定日（"2026-11-30"）。なければ null */
  dueOn: string | null;
};

/** K-01 種別の一覧の1件のうち、この画面が使う2項目（使っている備品の数・version は使わない） */
export type CategoryOptionResponse = {
  id: number;
  name: string;
};
