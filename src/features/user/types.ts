// user のまとまりの API で受け渡す値の型（Server の RestOutDto と同じ形）

/** I-01 ユーザのCSVを取り込む：返す値 */
export type UserImportResponse = {
  /** 登録した件数 */
  createdCount: number;
};
