// S-08 備品詳細で、表示とダイアログの入力チェックを同じにする決まり（詳細設計 S-08 の3章）
import { EMPTY, formatDate } from '../../../../common/format/format';
import type { EquipmentDetailResponse, LoanHistoryResponse } from '../types';
import { LOAN_FILTER_LABEL, STATUS_LABEL } from './searchConditions';

/** 昇降・ピボットの表示：あり／なし／未設定は「―」（10章 No.6） */
export function triStateLabel(value: boolean | null): string {
  if (value === null) {
    return EMPTY;
  }
  return value ? 'あり' : 'なし';
}

/** 管理状態の表示名 */
export function statusLabelOf(equipment: EquipmentDetailResponse): string {
  return STATUS_LABEL[equipment.status];
}

/**
 * 貸出状態の表示（3章 No.16、10章 No.3）。貸出中なら、廃棄でなければ「貸出中（氏名）」（氏名がなければ括弧なし）。
 * 保管中は、管理中のときだけ「保管中」。廃棄・不明の保管中は「―」
 */
export function loanLabelOf(equipment: EquipmentDetailResponse): string {
  if (equipment.loanStatus === 'LENT') {
    if (equipment.status === 'DISPOSED') {
      return EMPTY;
    }
    const name = equipment.borrowerName;
    return name ? `貸出中（${name}）` : '貸出中';
  }
  return equipment.status === 'MANAGED' ? LOAN_FILTER_LABEL.IN_STOCK : EMPTY;
}

/** 今の貸出（loans のうち、返却日が空の1件）。貸出中でないとき、見つからないときは null（3章の「今の貸出の見つけ方」） */
export function currentLoanOf(equipment: EquipmentDetailResponse): LoanHistoryResponse | null {
  if (equipment.loanStatus !== 'LENT') {
    return null;
  }
  return equipment.loans.find((loan) => loan.returnedOn === null) ?? null;
}

/** 前回の返却日（保管中のとき、loans の先頭の returnedOn）。ないときは null（3章の「前回の返却日」） */
export function previousReturnedOnOf(equipment: EquipmentDetailResponse): string | null {
  return equipment.loans[0]?.returnedOn ?? null;
}

/** 「確認した」を出すか（CONFIRM_ALL・管理中・今月確認済みでない。3章 No.20） */
export function canShowConfirm(equipment: EquipmentDetailResponse, hasConfirmAll: boolean): boolean {
  return hasConfirmAll && equipment.status === 'MANAGED' && !equipment.confirmedThisMonth;
}

/** 「返却を登録」を出すか（LOAN_MANAGE・貸出中。管理状態が不明でも出す。3章 No.21） */
export function canShowReturn(equipment: EquipmentDetailResponse, hasLoanManage: boolean): boolean {
  return hasLoanManage && equipment.loanStatus === 'LENT';
}

/** 「貸出を登録」を出すか（LOAN_MANAGE・管理中・保管中。3章 No.22） */
export function canShowLend(equipment: EquipmentDetailResponse, hasLoanManage: boolean): boolean {
  return hasLoanManage && equipment.status === 'MANAGED' && equipment.loanStatus === 'IN_STOCK';
}

/** ダイアログの「貸出する備品」「返却する備品」の備品の文字（管理番号・種別名・メーカー・モデル。S-06 と同じ形） */
export function equipmentSummaryText(equipment: EquipmentDetailResponse): string {
  const makerModel = [equipment.maker, equipment.model].filter((v) => v).join(' ');
  return `${equipment.managementNo}　${equipment.categoryName}${makerModel ? `　${makerModel}` : ''}`;
}

/** 日付の入力欄が受け取れる、いちばん後ろの日（年は4桁。4章） */
export const DATE_INPUT_MAX = '9999-12-31';

/** `YYYY-MM-DD` の形か */
export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** 借用者の欄に出す文字：「氏名（メールアドレス）」。メールアドレスが空のとき（S-10 の修正のダイアログの最初の借用者）は、氏名だけ */
export function userOptionLabel(user: { name: string; email: string }): string {
  return user.email === '' ? user.name : `${user.name}（${user.email}）`;
}

/** メッセージの ○/○ に入れる日付（2026/10/05 の形） */
export function dateForMessage(value: string): string {
  return formatDate(value);
}
