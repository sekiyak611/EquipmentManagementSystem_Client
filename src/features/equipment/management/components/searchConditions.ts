// S-07 備品一覧の「探す条件」（詳細設計 equipment/management/S-07_備品一覧.md の3章・5章・6章・7章）。
// 探す条件は、画面のアドレス（URL の ? の後ろ）が持つ。ここに、条件の型・URL との変換・最初の値・日本語の表示名を置く。
import type { EquipmentStatus } from '../types';

export type LoanFilter = 'ALL' | 'IN_STOCK' | 'LENT';
export type ConfirmFilter = 'ALL' | 'CONFIRMED' | 'UNCONFIRMED';
export type SortKey = 'managementNo' | 'lastConfirmedOn';

/** 探す条件 */
export type SearchConditions = {
  /** 前後の空白を取り除いたもの。空なら条件にしない */
  keyword: string;
  /** null ならすべての種別 */
  categoryId: number | null;
  /** 管理中・廃棄・不明の順に並べ、重なりを除いたもの。1つ以上 */
  status: EquipmentStatus[];
  loanStatus: LoanFilter;
  confirm: ConfirmFilter;
  sort: SortKey;
  /** true なら降順 */
  desc: boolean;
  /** 1から数える */
  page: number;
};

/** 管理状態の並び（固定。S-07 の3章 No.6） */
export const STATUS_ORDER: EquipmentStatus[] = ['MANAGED', 'DISPOSED', 'MISSING'];

/** 管理状態の最初の値（管理中・不明。廃棄は最初は出さない） */
export const DEFAULT_STATUS: EquipmentStatus[] = ['MANAGED', 'MISSING'];

export const DEFAULT_CONDITIONS: SearchConditions = {
  keyword: '',
  categoryId: null,
  status: DEFAULT_STATUS,
  loanStatus: 'ALL',
  confirm: 'ALL',
  sort: 'managementNo',
  desc: false,
  page: 1,
};

/** 選択肢の並び（S-07 の3章の表の順） */
export const LOAN_FILTERS: LoanFilter[] = ['ALL', 'IN_STOCK', 'LENT'];
export const CONFIRM_FILTERS: ConfirmFilter[] = ['ALL', 'CONFIRMED', 'UNCONFIRMED'];

/** 表示名（画面設計 10章。S-07 の3章の表） */
export const STATUS_LABEL: Record<EquipmentStatus, string> = {
  MANAGED: '管理中',
  DISPOSED: '廃棄',
  MISSING: '不明',
};
export const LOAN_FILTER_LABEL: Record<LoanFilter, string> = {
  ALL: 'すべて',
  IN_STOCK: '保管中',
  LENT: '貸出中',
};
export const CONFIRM_FILTER_LABEL: Record<ConfirmFilter, string> = {
  ALL: 'すべて',
  CONFIRMED: '今月確認済み',
  UNCONFIRMED: '未確認',
};

/** よく使う絞り込み（S-07 の3章。押すと、管理状態・貸出状態・確認だけをまとめて切り替える） */
export const PRESETS = {
  inventory: { status: ['MANAGED', 'MISSING'], loanStatus: 'ALL', confirm: 'UNCONFIRMED' },
  unconfirmedInStock: { status: ['MANAGED'], loanStatus: 'IN_STOCK', confirm: 'UNCONFIRMED' },
} as const satisfies Record<string, Pick<SearchConditions, 'status' | 'loanStatus' | 'confirm'>>;

const MAX_INT = 2147483647;

function isStatus(value: string): value is EquipmentStatus {
  return (STATUS_ORDER as string[]).includes(value);
}

/** 1 以上 2147483647 以下の整数（先頭が 0 でない数字だけ）なら、その数。それ以外は null */
function positiveInt(value: string | null): number | null {
  if (value === null || !/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const n = Number(value);
  return n <= MAX_INT ? n : null;
}

function sameStatus(a: EquipmentStatus[], b: EquipmentStatus[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * URL から、探す条件を読む。決まった値でない条件は、その条件だけ最初の値にする（S-07 の6章・10章 No.11）。
 * 例：?sort=abc、?page=0、?loanStatus=X、?status=（空）、?categoryId=abc
 */
export function parseSearchParams(params: URLSearchParams): SearchConditions {
  const rawStatus = params.getAll('status');
  const status =
    rawStatus.length > 0 && rawStatus.every(isStatus)
      ? STATUS_ORDER.filter((value) => rawStatus.includes(value))
      : DEFAULT_STATUS;

  const loan = params.get('loanStatus');
  const loanStatus: LoanFilter = loan === 'IN_STOCK' || loan === 'LENT' ? loan : 'ALL';

  const confirmValue = params.get('confirm');
  const confirm: ConfirmFilter =
    confirmValue === 'CONFIRMED' || confirmValue === 'UNCONFIRMED' ? confirmValue : 'ALL';

  const sortValue = params.get('sort');
  let sort: SortKey = 'managementNo';
  let desc = false;
  if (sortValue === 'managementNo' || sortValue === 'managementNo,desc') {
    desc = sortValue.endsWith(',desc');
  } else if (sortValue === 'lastConfirmedOn' || sortValue === 'lastConfirmedOn,desc') {
    sort = 'lastConfirmedOn';
    desc = sortValue.endsWith(',desc');
  }

  return {
    keyword: (params.get('keyword') ?? '').trim(),
    categoryId: positiveInt(params.get('categoryId')),
    status,
    loanStatus,
    confirm,
    sort,
    desc,
    page: positiveInt(params.get('page')) ?? 1,
  };
}

/** 探す条件を URL にする。最初の値のものは書かない（S-07 の5章）。並びは、いつも同じ */
export function toSearchParams(conditions: SearchConditions): URLSearchParams {
  const params = new URLSearchParams();
  if (conditions.keyword !== '') {
    params.set('keyword', conditions.keyword);
  }
  if (conditions.categoryId !== null) {
    params.set('categoryId', String(conditions.categoryId));
  }
  if (!sameStatus(conditions.status, DEFAULT_STATUS)) {
    conditions.status.forEach((value) => params.append('status', value));
  }
  if (conditions.loanStatus !== 'ALL') {
    params.set('loanStatus', conditions.loanStatus);
  }
  if (conditions.confirm !== 'ALL') {
    params.set('confirm', conditions.confirm);
  }
  if (conditions.sort !== 'managementNo' || conditions.desc) {
    params.set('sort', conditions.desc ? `${conditions.sort},desc` : conditions.sort);
  }
  if (conditions.page > 1) {
    params.set('page', String(conditions.page));
  }
  return params;
}

/**
 * C-01 に送る値にする（S-07 の7章 No.2）。
 * status は、最初の値のときも必ず送る（送らないと C-01 が「すべての管理状態」になり、廃棄の備品まで出るため）
 */
export function toApiQuery(conditions: SearchConditions): URLSearchParams {
  const params = new URLSearchParams();
  if (conditions.keyword !== '') {
    params.set('keyword', conditions.keyword);
  }
  if (conditions.categoryId !== null) {
    params.set('categoryId', String(conditions.categoryId));
  }
  conditions.status.forEach((value) => params.append('status', value));
  params.set('loanStatus', conditions.loanStatus);
  params.set('confirm', conditions.confirm);
  params.set('sort', conditions.desc ? `${conditions.sort},desc` : conditions.sort);
  params.set('page', String(conditions.page));
  return params;
}
