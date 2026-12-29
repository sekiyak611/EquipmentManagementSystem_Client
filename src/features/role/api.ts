// role の API の呼び出し（詳細設計 role/S-16_権限一覧.md 7章）
import { apiGet } from '../../common/api/client';
import type { RoleResponse } from './types';

/** H-01 権限の一覧（並び順はサーバーが決める） */
export function getRoles(): Promise<RoleResponse[]> {
  return apiGet<RoleResponse[]>('/api/roles');
}
