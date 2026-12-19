// S-10 貸出履歴で、表の表示と、修正のダイアログの入力チェックの決まり（詳細設計 equipment/management/S-10_貸出履歴.md の3章・4章）
import { EMPTY } from '../../../../common/format/format';
import type { LoanHistoryItemResponse } from '../types';
import { isIsoDate } from './equipmentDetailDisplay';

/** 誤りの文（メッセージ一覧 3章 S-10。一字も変えない） */
export const BORROWER_MESSAGE = '借用者を選んでください'; // E00023
export const LENT_ON_MESSAGE = '貸出日は今日以前の日付を入力してください'; // E00024
export const DUE_ON_MESSAGE = '返却予定日は貸出日以降の日付を入力してください'; // E00026
export const RETURNED_ON_FUTURE_MESSAGE = '返却日は今日以前の日付を入力してください'; // E00027（S-08 の返却のダイアログと同じ文。10章 No.12）
export const RETURNED_ON_BEFORE_LENT_MESSAGE = '返却日は貸出日以降にしてください'; // E00041
export const MEMO_MESSAGE = 'メモは200文字以内で入力してください'; // E00014
/** 貸出日の期間の始めが終わりより後ろのとき（探す条件。10章 No.3） */
export const LENT_RANGE_MESSAGE = '貸出日の終わりは、始まり以降の日付を入力してください'; // E00097

/** 取り消しの確認の文（M-070） */
export const CANCEL_CONFIRM_MESSAGE = 'この履歴を取り消します。誤って登録した履歴だけを取り消してください。';

/** メモの文字数の上限 */
export const MEMO_MAX_LENGTH = 200;

/** メーカー・モデルの表示：半角の空白でつなぐ。片方だけならその方だけ。両方なければ「―」（10章 No.5） */
export function makerModelText(item: Pick<LoanHistoryItemResponse, 'maker' | 'model'>): string {
  const text = [item.maker, item.model].filter((v) => v).join(' ');
  return text === '' ? EMPTY : text;
}

/** 登録した人の表示：SELF → 本人、ADMIN → 総務 */
export function registeredByLabel(registeredBy: LoanHistoryItemResponse['registeredBy']): string {
  return registeredBy === 'SELF' ? '本人' : '総務';
}

/** 修正のダイアログの入力欄の値（日付は `YYYY-MM-DD` か空の文字） */
export type LoanEditValues = {
  /** 借用者を選んでいて、欄の文字が選んだ人の表示と同じか */
  borrowerSelected: boolean;
  lentOn: string;
  dueOn: string;
  returnedOn: string;
  memo: string;
};

/** 日付の入力欄が、日付として読めない入力（途中までしか入れていない、など）か（入力欄の validity.badInput） */
export type LoanEditUnreadable = { lentOn: boolean; dueOn: boolean; returnedOn: boolean };

export type LoanEditErrors = {
  borrower: string | null;
  lentOn: string | null;
  dueOn: string | null;
  returnedOn: string | null;
  memo: string | null;
};

export const NO_LOAN_EDIT_ERRORS: LoanEditErrors = {
  borrower: null,
  lentOn: null,
  dueOn: null,
  returnedOn: null,
  memo: null,
};

export function hasLoanEditError(errors: LoanEditErrors): boolean {
  return Object.values(errors).some((message) => message !== null);
}

/**
 * 修正のダイアログの入力チェック（S-10 の4章）。1つの欄に1つの文だけ出す（先に当たったもの）。誤りのある欄は、まとめてすべて返す。
 * 返却日を空にできるか・期間が重ならないかは、画面は確かめない（サーバーの答えを出す）。
 *
 * @param today 今日（日本時間。`YYYY-MM-DD`）
 */
export function validateLoanEdit(values: LoanEditValues, unreadable: LoanEditUnreadable, today: string): LoanEditErrors {
  const errors: LoanEditErrors = { ...NO_LOAN_EDIT_ERRORS };
  if (!values.borrowerSelected) {
    errors.borrower = BORROWER_MESSAGE;
  }
  const lentReadable = !unreadable.lentOn && isIsoDate(values.lentOn);
  if (!lentReadable || values.lentOn > today) {
    // 空・日付として読めない入力・形の誤り・今日より後
    errors.lentOn = LENT_ON_MESSAGE;
  }
  if (unreadable.dueOn || (values.dueOn !== '' && !isIsoDate(values.dueOn))) {
    errors.dueOn = DUE_ON_MESSAGE;
  } else if (values.dueOn !== '' && lentReadable && values.dueOn < values.lentOn) {
    errors.dueOn = DUE_ON_MESSAGE;
  }
  if (unreadable.returnedOn || (values.returnedOn !== '' && !isIsoDate(values.returnedOn))) {
    errors.returnedOn = RETURNED_ON_FUTURE_MESSAGE;
  } else if (values.returnedOn !== '') {
    if (values.returnedOn > today) {
      errors.returnedOn = RETURNED_ON_FUTURE_MESSAGE;
    } else if (lentReadable && values.returnedOn < values.lentOn) {
      errors.returnedOn = RETURNED_ON_BEFORE_LENT_MESSAGE;
    }
  }
  if (values.memo.trim().length > MEMO_MAX_LENGTH) {
    errors.memo = MEMO_MESSAGE;
  }
  return errors;
}
