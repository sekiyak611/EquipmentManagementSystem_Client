// management の API の呼び出し（詳細設計 equipment/management/S-07_備品一覧.md 7章）
import { apiDelete, apiGet, apiPost, apiPut } from '../../../common/api/client';
import { toApiQuery, type SearchConditions } from './components/searchConditions';
import type {
  CategoryOptionResponse,
  DeleteWarningResponse,
  EquipmentCreateRequest,
  EquipmentDetailResponse,
  EquipmentListResponse,
  EquipmentLoanRequest,
  EquipmentLoanResponse,
  EquipmentReturnRequest,
  EquipmentSummaryResponse,
  EquipmentUpdateRequest,
  UserOptionResponse,
} from './types';

/** C-01 備品を探す（探す条件で絞り込んだ、1ページ分の一覧） */
export function getEquipmentList(conditions: SearchConditions): Promise<EquipmentListResponse> {
  return apiGet<EquipmentListResponse>(`/api/equipment?${toApiQuery(conditions).toString()}`);
}

/** K-01 種別の一覧（「種別」の選択肢に使う。id・name・initial だけ使う） */
export function getCategoryOptions(): Promise<CategoryOptionResponse[]> {
  return apiGet<CategoryOptionResponse[]>('/api/categories');
}

/**
 * C-06 確認した。確認したあとの備品の1件が返る。
 * 備品の id（C-02・C-05・C-06・C-07・C-08 の id）は、URL の文字のまま渡してよい（数 | 文字）。18桁の id は、数にすると丸まるため（詳細設計 S-08 6章。障害 ZPOP-463）。文字を渡すときは、ID_PATTERN で検査したものだけにする
 */
export function confirmEquipment(id: number | string): Promise<EquipmentSummaryResponse> {
  return apiPost<EquipmentSummaryResponse>(`/api/equipment/${id}/confirmation`);
}

/** C-02 備品1件（S-09 の編集で、入力欄の最初の値と version に使う） */
export function getEquipment(id: number | string): Promise<EquipmentDetailResponse> {
  return apiGet<EquipmentDetailResponse>(`/api/equipment/${id}`);
}

/** C-03 備品を登録する。登録した備品の1件（C-01 と同じ形）が返る */
export function createEquipment(request: EquipmentCreateRequest): Promise<EquipmentSummaryResponse> {
  return apiPost<EquipmentSummaryResponse>('/api/equipment', request);
}

/** C-04 備品を変える。変えたあとの備品の1件（C-01 と同じ形）が返る */
export function updateEquipment(id: number, request: EquipmentUpdateRequest): Promise<EquipmentSummaryResponse> {
  return apiPut<EquipmentSummaryResponse>(`/api/equipment/${id}`, request);
}

/**
 * C-05 備品を削除する（S-08）。削除できたら null。警告のとき（管理状態が廃棄・不明）は、削除せずに DeleteWarningResponse が返る。
 * 「それでも削除する」のときだけ warningConfirmed=true を付ける
 */
export function deleteEquipment(id: number | string, warningConfirmed: boolean): Promise<DeleteWarningResponse | null> {
  const query = warningConfirmed ? '?warningConfirmed=true' : '';
  return apiDelete<DeleteWarningResponse | null>(`/api/equipment/${id}${query}`);
}

/** C-07 貸出を登録する（S-08。総務が、借用者を選んで登録する） */
export function createEquipmentLoan(id: number | string, request: EquipmentLoanRequest): Promise<EquipmentLoanResponse> {
  return apiPost<EquipmentLoanResponse>(`/api/equipment/${id}/loans`, request);
}

/** C-08 返却を登録する（S-08） */
export function returnEquipment(id: number | string, request: EquipmentReturnRequest): Promise<EquipmentLoanResponse> {
  return apiPost<EquipmentLoanResponse>(`/api/equipment/${id}/return`, request);
}

/** G-07 借用者の候補（氏名かメールアドレスで探す。最大20件。keyword が空なら送らない） */
export function getUserOptions(keyword: string): Promise<UserOptionResponse[]> {
  const query = keyword === '' ? '' : `?keyword=${encodeURIComponent(keyword)}`;
  return apiGet<UserOptionResponse[]>(`/api/users/options${query}`);
}
