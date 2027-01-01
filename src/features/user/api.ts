// user のまとまりの API の呼び出し（詳細設計 user/S-18_ユーザの一括登録.md 7章）
import { apiPost } from '../../common/api/client';
import type { UserImportResponse } from './types';

/** I-01 ユーザのCSVを取り込む。ファイルは multipart/form-data の file で送る */
export function createUsersByCsv(file: File): Promise<UserImportResponse> {
  const form = new FormData();
  form.append('file', file);
  return apiPost<UserImportResponse>('/api/imports/users', form);
}
