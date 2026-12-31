// S-17 の入力欄の値の扱い（詳細設計 role/S-17_権限登録・編集.md の3〜5章）
import type { RoleCreateRequest, RoleDetailResponse } from '../types';

/** 権限の名前の上限（画面設計 20章） */
const NAME_MAX = 30;

export type RoleFormValues = {
  name: string;
  permissionCodes: string[];
};

export type RoleFormErrors = {
  name?: string;
  permissionCodes?: string;
};

/** 画面を開いたときの値。登録なら空 */
export function initialValuesOf(role: RoleDetailResponse | null): RoleFormValues {
  return role ? { name: role.name, permissionCodes: role.permissionCodes } : { name: '', permissionCodes: [] };
}

/** 送る値。名前の前後の空白（全角の空白も）は取り除く。H-04 は、これに version を足して送る */
export function toRequest(values: RoleFormValues): RoleCreateRequest {
  return { name: values.name.trim(), permissionCodes: values.permissionCodes };
}

/** 入力チェック。誤りがなければ空のオブジェクト */
export function validate(values: RoleFormValues): RoleFormErrors {
  const errors: RoleFormErrors = {};
  // 送る値と同じ直し方をしてから確かめる。文字数はサーバーの @Size と同じ数え方
  const { name } = toRequest(values);
  if (name === '') {
    errors.name = '権限の名前を入力してください';
  } else if (name.length > NAME_MAX) {
    errors.name = '権限の名前は30文字以内で入力してください';
  }
  if (values.permissionCodes.length === 0) {
    errors.permissionCodes = '権限項目を1つ以上選んでください';
  }
  return errors;
}

/** 入力を変えたか（名前の文字か、チェックの組み合わせが違う） */
export function isChanged(initial: RoleFormValues, values: RoleFormValues): boolean {
  return (
    initial.name !== values.name ||
    initial.permissionCodes.length !== values.permissionCodes.length ||
    initial.permissionCodes.some((code) => !values.permissionCodes.includes(code))
  );
}
