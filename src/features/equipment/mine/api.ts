// mine（自分の備品）の API の呼び出し（詳細設計 equipment/mine/S-05_自分の備品.md 7章）
import { apiGet, apiPost } from '../../../common/api/client';
import type {
  AvailableEquipmentListResponse,
  CategoryOptionResponse,
  ConfirmRequest,
  LoanCreateRequest,
  MyLoanItemResponse,
  MyLoansResponse,
  ReturnRequest,
} from './types';

/** B-01 自分が借りている備品の一覧と、今月の確認の案内 */
export function getMyLoans(): Promise<MyLoansResponse> {
  return apiGet<MyLoansResponse>('/api/me/loans');
}

/** B-04 確認した（1件でも配列で送る）。更新したあとの最新の一覧が返る */
export function confirmEquipment(request: ConfirmRequest): Promise<MyLoansResponse> {
  return apiPost<MyLoansResponse>('/api/me/confirmations', request);
}

/** B-03 備品を返す。返却日は送らない（サーバーが今日の日付を入れる）。返したあとの最新の一覧が返る */
export function returnLoan(loanId: number, request: ReturnRequest): Promise<MyLoansResponse> {
  return apiPost<MyLoansResponse>(`/api/me/loans/${loanId}/return`, request);
}

// ここから S-06 備品を借りる（詳細設計 equipment/mine/S-06_備品を借りる.md 7章）

/** B-05 に送る探す条件 */
export type AvailableEquipmentQuery = {
  /** 前後の空白を取り除いた文字。空なら送らない */
  keyword: string;
  /** 種別のID。null（すべて）なら送らない */
  categoryId: number | null;
  /** 何ページ目か（1から） */
  page: number;
};

/** K-01 種別の一覧（「種別」の選択肢に使う。id と name だけ使う） */
export function getCategoryOptions(): Promise<CategoryOptionResponse[]> {
  return apiGet<CategoryOptionResponse[]>('/api/categories');
}

/** B-05 借りられる備品（管理中・保管中）を探す。20件ずつ */
export function getAvailableEquipment(query: AvailableEquipmentQuery): Promise<AvailableEquipmentListResponse> {
  const params = new URLSearchParams();
  if (query.keyword !== '') {
    params.set('keyword', query.keyword);
  }
  if (query.categoryId !== null) {
    params.set('categoryId', String(query.categoryId));
  }
  params.set('page', String(query.page));
  return apiGet<AvailableEquipmentListResponse>(`/api/me/available-equipment?${params.toString()}`);
}

/** B-02 備品を借りる。作った貸出履歴の1件が返る（201） */
export function createLoan(request: LoanCreateRequest): Promise<MyLoanItemResponse> {
  return apiPost<MyLoanItemResponse>('/api/me/loans', request);
}
