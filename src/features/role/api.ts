// role の API の呼び出し（詳細設計 role/S-16_権限一覧.md・S-17_権限登録・編集.md の7章）
import { apiDelete, apiGet, apiPost, apiPut } from '../../common/api/client';
import type {
  PermissionResponse,
  RoleCreateRequest,
  RoleDetailResponse,
  RoleResponse,
  RoleUpdateRequest,
} from './types';

/** H-01 権限の一覧（並び順はサーバーが決める） */
export function getRoles(): Promise<RoleResponse[]> {
  return apiGet<RoleResponse[]>('/api/roles');
}

/** H-02 権限1つ */
export function getRole(id: number): Promise<RoleDetailResponse> {
  return apiGet<RoleDetailResponse>(`/api/roles/${id}`);
}

/** H-03 権限を作る */
export function createRole(request: RoleCreateRequest): Promise<RoleResponse> {
  return apiPost<RoleResponse>('/api/roles', request);
}

/** H-04 権限を変える */
export function updateRole(id: number, request: RoleUpdateRequest): Promise<RoleDetailResponse> {
  return apiPut<RoleDetailResponse>(`/api/roles/${id}`, request);
}

/** H-05 権限を消す */
export function deleteRole(id: number): Promise<null> {
  return apiDelete<null>(`/api/roles/${id}`);
}

/** H-06 権限項目の一覧（並び順はサーバーが決める） */
export function getPermissions(): Promise<PermissionResponse[]> {
  return apiGet<PermissionResponse[]>('/api/permissions');
}
