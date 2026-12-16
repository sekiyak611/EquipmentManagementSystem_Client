// S-07 備品一覧の、表（PC）とカード（スマートフォン）で同じにする表示の決まり（詳細設計 S-07 の3章）
import { alpha, type Theme } from '@mui/material/styles';
import { EMPTY, orDash } from '../../../../common/format/format';
import type { EquipmentSummaryResponse } from '../types';
import { LOAN_FILTER_LABEL } from './searchConditions';

/** 貸出状態の表示。管理中のときだけ、保管中・貸出中。廃棄・不明のときは「―」（10章 No.2） */
export function loanLabelOf(item: EquipmentSummaryResponse): string {
  return item.status === 'MANAGED' ? LOAN_FILTER_LABEL[item.loanStatus] : EMPTY;
}

/** 借用者の表示。管理中のときだけ氏名。ないとき、廃棄・不明のときは「―」（10章 No.2） */
export function borrowerOf(item: EquipmentSummaryResponse): string {
  return item.status === 'MANAGED' ? orDash(item.borrowerName) : EMPTY;
}

/** 行（カード）の背景色。廃棄＝灰色、不明＝青色、管理中＝なし（色の濃さは MUI のテーマの色のうすい色。10章 No.9） */
export function rowBackground(status: EquipmentSummaryResponse['status']) {
  return (theme: Theme): string | undefined => {
    if (status === 'DISPOSED') {
      return theme.palette.grey[200];
    }
    if (status === 'MISSING') {
      return alpha(theme.palette.info.main, 0.15);
    }
    return undefined;
  };
}

/** 最終確認日の黄色。今月確認済みでないとき（未記入・先月以前）。管理状態に関わらず付ける（10章 No.9） */
export function unconfirmedBackground(item: Pick<EquipmentSummaryResponse, 'confirmedThisMonth'>) {
  return (theme: Theme): string | undefined =>
    item.confirmedThisMonth ? undefined : alpha(theme.palette.warning.main, 0.3);
}

/** 「確認した」「確認済み」を出す行か（管理中の備品だけ。S-07 の3章 No.23・24） */
export function canShowConfirm(item: EquipmentSummaryResponse): boolean {
  return item.status === 'MANAGED';
}
