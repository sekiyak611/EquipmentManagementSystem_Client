// S-10 貸出履歴の「探す条件」（詳細設計 equipment/management/S-10_貸出履歴.md の3章・5章・6章・7章）。
// 探す条件は、画面のアドレス（URL の ? の後ろ）が持つ。ここに、条件の型・URL との変換・最初の値・日本語の表示名を置く。
// URL の名前と値は、D-01 のクエリと同じ（managementNo・borrower・lentFrom・lentTo・returnStatus・page）。

export type ReturnStatus = 'ALL' | 'LENT' | 'RETURNED';

/** 探す条件 */
export type LoanHistoryConditions = {
  /** 前後の空白を取り除いたもの。空なら条件にしない */
  managementNo: string;
  /** 同上 */
  borrower: string;
  /** 貸出日の期間の始め（2026-12-01 の形）。空なら条件にしない */
  lentFrom: string;
  /** 貸出日の期間の終わり。空なら条件にしない */
  lentTo: string;
  returnStatus: ReturnStatus;
  /** 1から数える */
  page: number;
};

export const DEFAULT_CONDITIONS: LoanHistoryConditions = {
  managementNo: '',
  borrower: '',
  lentFrom: '',
  lentTo: '',
  returnStatus: 'ALL',
  page: 1,
};

/** 状態の選択肢の並びと表示名（S-10 の3章。画面設計 13章） */
export const RETURN_STATUSES: ReturnStatus[] = ['ALL', 'LENT', 'RETURNED'];
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  ALL: 'すべて',
  LENT: '貸出中',
  RETURNED: '返却済み',
};

/** 管理番号・借用者の文字数の上限（D-01 の12章 No.18） */
export const KEYWORD_MAX_LENGTH = 100;

/** page に入れられる桁数（D-01 は int に収まる数だけを受ける。9桁までの整数） */
const PAGE_PATTERN = /^[1-9]\d{0,8}$/;

/** 実在する日付で、年が4桁の `YYYY-MM-DD` か（2026-13-40 などは false） */
export function isRealIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // 年が 0〜99 でも、そのままの年として扱う（Date.UTC は 0〜99 を 1900 年代にするため）
  const date = new Date(Date.UTC(2000, m - 1, d));
  date.setUTCFullYear(y);
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function keywordOf(value: string | null): string {
  const trimmed = (value ?? '').trim();
  return trimmed.length > KEYWORD_MAX_LENGTH ? '' : trimmed;
}

function dateOf(value: string | null): string {
  return value !== null && isRealIsoDate(value) ? value : '';
}

/**
 * URL から、探す条件を読む。決まった値でない条件は、その条件だけ最初の値にする（S-10 の6章・10章 No.15）。
 * 例：?returnStatus=X、?page=0、?lentFrom=2026-13-40、100文字を超える管理番号、lentFrom が lentTo より後ろ（lentTo を消す）
 */
export function parseSearchParams(params: URLSearchParams): LoanHistoryConditions {
  const status = params.get('returnStatus');
  const returnStatus: ReturnStatus = status === 'LENT' || status === 'RETURNED' ? status : 'ALL';
  const lentFrom = dateOf(params.get('lentFrom'));
  let lentTo = dateOf(params.get('lentTo'));
  if (lentFrom !== '' && lentTo !== '' && lentFrom > lentTo) {
    lentTo = '';
  }
  const page = params.get('page');
  return {
    managementNo: keywordOf(params.get('managementNo')),
    borrower: keywordOf(params.get('borrower')),
    lentFrom,
    lentTo,
    returnStatus,
    page: page !== null && PAGE_PATTERN.test(page) ? Number(page) : 1,
  };
}

/** 探す条件を URL にする。最初の値のものは書かない。並びは、いつも同じ。D-01 に送る値も、これと同じ（S-10 の7章 No.1） */
export function toSearchParams(conditions: LoanHistoryConditions): URLSearchParams {
  const params = new URLSearchParams();
  if (conditions.managementNo !== '') {
    params.set('managementNo', conditions.managementNo);
  }
  if (conditions.borrower !== '') {
    params.set('borrower', conditions.borrower);
  }
  if (conditions.lentFrom !== '') {
    params.set('lentFrom', conditions.lentFrom);
  }
  if (conditions.lentTo !== '') {
    params.set('lentTo', conditions.lentTo);
  }
  if (conditions.returnStatus !== 'ALL') {
    params.set('returnStatus', conditions.returnStatus);
  }
  if (conditions.page > 1) {
    params.set('page', String(conditions.page));
  }
  return params;
}
