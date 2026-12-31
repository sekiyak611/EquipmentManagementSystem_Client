// role の API で受け渡す値の型（API設計 3.8、詳細設計 role/H-01_権限一覧.md の3章。形は Server の返す値と同じ）

/** 権限が含んでいる権限項目1件 */
export type RolePermissionResponse = {
  code: string;
  name: string;
};

/** 権限の1件（H-01 の data の1件） */
export type RoleResponse = {
  id: number;
  name: string;
  /** 含んでいる権限項目（権限項目の並び順）。0件なら空 */
  permissions: RolePermissionResponse[];
  /** 割り当てている人数（削除されていないユーザ） */
  userCount: number;
};

/** 権限項目の1件（H-06 の data の1件） */
export type PermissionResponse = {
  code: string;
  name: string;
  /** 区分（備品／貸出／確認／ユーザ・権限） */
  group: string;
};

/** 権限1つ（H-02・H-04 の data） */
export type RoleDetailResponse = {
  id: number;
  name: string;
  /** 含んでいる権限項目のコード */
  permissionCodes: string[];
  /** 変える（H-04）ときに送り返す番号 */
  version: number;
};

/** H-03 で送る値 */
export type RoleCreateRequest = {
  name: string;
  permissionCodes: string[];
};

/** H-04 で送る値 */
export type RoleUpdateRequest = {
  name: string;
  permissionCodes: string[];
  version: number;
};
