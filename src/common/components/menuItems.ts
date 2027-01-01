// 共通ヘッダーのメニューに出す画面（画面設計 1.1、画面一覧 4章、詳細設計 common.md 11.4）。
// 画面を作ったら、ここに1行足す（CLAUDE.md 9章：2人で共有するファイル）。
// 並びは、画面一覧 4章の「メニューから開く画面」の順にする。

/** メニューの1行 */
export type MenuItemDef = {
  /** メニューに出す名前（画面一覧 2章の画面の名前） */
  label: string;
  /** 移る先のアドレス（routes.tsx と同じもの） */
  path: string;
  /**
   * この画面を開ける権限項目のコード（データ設計 5.3）。null ならログインしている人なら誰でも。
   * 持っていない人には、メニューに出さない（画面設計 1.1）。表示を隠すだけで、確かめはサーバーが行う
   */
  permission: string | null;
};

export const MENU_ITEMS: MenuItemDef[] = [
  { label: '自分の備品', path: '/my-equipment', permission: 'LOAN_SELF' },
  { label: '備品を借りる', path: '/borrow', permission: 'LOAN_SELF' },
  // 社員全員が使う画面。権限項目は要らない（S-07 の10章 No.19）
  { label: '備品一覧', path: '/equipment', permission: null },
  { label: '貸出履歴', path: '/loans', permission: 'LOAN_HISTORY_VIEW' },
  { label: '最終確認日の一括更新', path: '/equipment/confirm', permission: 'CONFIRM_CSV' },
  { label: '催促履歴', path: '/reminders', permission: 'REMINDER_LOG_VIEW' },
  { label: '種別管理', path: '/categories', permission: 'CATEGORY_MANAGE' },
  { label: '権限一覧', path: '/roles', permission: 'PERMISSION_VIEW' },
  { label: 'ユーザの一括登録（移行）', path: '/users/import', permission: 'USER_CREATE' },
  { label: '備品の一括登録（移行）', path: '/equipment/import', permission: 'EQUIPMENT_CREATE' },
  { label: '今貸出中の情報の一括登録（移行）', path: '/loans/import', permission: 'LOAN_MANAGE' },
];
