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
