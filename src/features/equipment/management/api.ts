// management の API の呼び出し（詳細設計 equipment/management/S-07_備品一覧.md 7章）
import { apiGet, apiPost } from '../../../common/api/client';
import { toApiQuery, type SearchConditions } from './components/searchConditions';
import type { CategoryOptionResponse, EquipmentListResponse, EquipmentSummaryResponse } from './types';

/** C-01 備品を探す（探す条件で絞り込んだ、1ページ分の一覧） */
export function getEquipmentList(conditions: SearchConditions): Promise<EquipmentListResponse> {
  return apiGet<EquipmentListResponse>(`/api/equipment?${toApiQuery(conditions).toString()}`);
}

/** K-01 種別の一覧（「種別」の選択肢に使う。id と name だけ使う） */
export function getCategoryOptions(): Promise<CategoryOptionResponse[]> {
  return apiGet<CategoryOptionResponse[]>('/api/categories');
}

/** C-06 確認した。確認したあとの備品の1件が返る */
export function confirmEquipment(id: number): Promise<EquipmentSummaryResponse> {
  return apiPost<EquipmentSummaryResponse>(`/api/equipment/${id}/confirmation`);
}
