// S-12 催促履歴の「探す条件」（詳細設計 equipment/reminder/S-12_催促履歴.md の3章・5章・6章・7章）。
// 探す条件は、画面のアドレス（URL の ? の後ろ）が持つ。ここに、条件の型・URL との変換・最初の値・日本語の表示名を置く。
// URL の名前と値は、E-04 のクエリと同じ（sentFrom・sentTo・result・recipientName・page）。
import { isRealIsoDate } from '../../../../common/format/format';
import type { ReminderResult } from '../types';

export type ResultCondition = 'ALL' | ReminderResult;

/** 探す条件 */
export type ReminderLogConditions = {
  /** 送った日の期間の始め（2026-11-01 の形）。空なら条件にしない */
  sentFrom: string;
  /** 送った日の期間の終わり。空なら条件にしない */
  sentTo: string;
  result: ResultCondition;
  /** 前後の空白を取り除いたもの。空なら条件にしない */
  recipientName: string;
  /** 1から数える */
  page: number;
};

export const DEFAULT_CONDITIONS: ReminderLogConditions = {
  sentFrom: '',
  sentTo: '',
  result: 'ALL',
  recipientName: '',
  page: 1,
};

/** 結果の選択肢の並びと表示名（S-12 の3章。画面設計 15章） */
export const RESULT_CONDITIONS: ResultCondition[] = ['ALL', 'SUCCESS', 'FAILURE'];
export const RESULT_CONDITION_LABEL: Record<ResultCondition, string> = {
  ALL: 'すべて',
  SUCCESS: '成功',
  FAILURE: '失敗',
};

/** 宛先の氏名の文字数の上限（E-04 の6章） */
export const RECIPIENT_NAME_MAX_LENGTH = 100;

/** page に入れられる桁数（9桁までの整数） */
const PAGE_PATTERN = /^[1-9]\d{0,8}$/;

function nameOf(value: string | null): string {
  const trimmed = (value ?? '').trim();
  return trimmed.length > RECIPIENT_NAME_MAX_LENGTH ? '' : trimmed;
}

function dateOf(value: string | null): string {
  return value !== null && isRealIsoDate(value) ? value : '';
}

/**
 * URL から、探す条件を読む。決まった値でない条件は、その条件だけ最初の値にする（S-12 の6章）。
 * 例：?result=X、?page=0、?sentFrom=2026-13-40、100文字を超える氏名、sentFrom が sentTo より後ろ（sentTo を消す）
 */
export function parseSearchParams(params: URLSearchParams): ReminderLogConditions {
  const result = params.get('result');
  const sentFrom = dateOf(params.get('sentFrom'));
  let sentTo = dateOf(params.get('sentTo'));
  if (sentFrom !== '' && sentTo !== '' && sentFrom > sentTo) {
    sentTo = '';
  }
  const page = params.get('page');
  return {
    sentFrom,
    sentTo,
    result: result === 'SUCCESS' || result === 'FAILURE' ? result : 'ALL',
    recipientName: nameOf(params.get('recipientName')),
    page: page !== null && PAGE_PATTERN.test(page) ? Number(page) : 1,
  };
}

/** 探す条件を URL にする。最初の値のものは書かない。並びは、いつも同じ。E-04 に送る値も、これと同じ（S-12 の7章 No.2） */
export function toSearchParams(conditions: ReminderLogConditions): URLSearchParams {
  const params = new URLSearchParams();
  if (conditions.sentFrom !== '') {
    params.set('sentFrom', conditions.sentFrom);
  }
  if (conditions.sentTo !== '') {
    params.set('sentTo', conditions.sentTo);
  }
  if (conditions.result !== 'ALL') {
    params.set('result', conditions.result);
  }
  if (conditions.recipientName !== '') {
    params.set('recipientName', conditions.recipientName);
  }
  if (conditions.page > 1) {
    params.set('page', String(conditions.page));
  }
  return params;
}
