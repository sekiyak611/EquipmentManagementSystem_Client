// S-09 備品登録・編集の、入力欄の値・入力チェック・送る値への直し方・種別の自動選択
// （詳細設計 equipment/management/S-09_備品登録・編集.md 3章・4章・5章・7章。メッセージは画面設計 12章の文のまま）
import type {
  CategoryOptionResponse,
  EquipmentCreateRequest,
  EquipmentDetailResponse,
  EquipmentStatus,
  EquipmentUpdateRequest,
  LoanStatus,
} from '../types';

/** 昇降・ピボットの選び方（未設定＝null、あり＝true、なし＝false） */
export type TriState = 'unset' | 'yes' | 'no';

/** 入力欄の値（日付は「2026-11-25」の形か空。種別は選んだ id の文字か空） */
export type EquipmentFormValues = {
  managementNo: string;
  categoryId: string;
  maker: string;
  model: string;
  serialNo: string;
  size: string;
  resolution: string;
  heightAdjustable: TriState;
  pivot: TriState;
  purchasedOn: string;
  warrantyUntil: string;
  status: EquipmentStatus;
  disposedOn: string;
  note: string;
};

export type FieldName = keyof EquipmentFormValues;

/** 入力欄ごとの誤りの文 */
export type FormErrors = Partial<Record<FieldName, string>>;

/** 日付の入力欄（日付として読めないかを、入力欄から読むもの。4章） */
export type DateFieldName = 'purchasedOn' | 'warrantyUntil' | 'disposedOn';

/** 日付として読めない入力があるか（入力欄の validity.badInput）。日付の欄ごと */
export type UnreadableDates = Partial<Record<DateFieldName, boolean>>;

/** API が errors の field に使う名前（画面の入力欄の名前と同じ。C-03・C-04 の6章） */
export const FIELD_NAMES: FieldName[] = [
  'managementNo',
  'categoryId',
  'maker',
  'model',
  'serialNo',
  'size',
  'resolution',
  'heightAdjustable',
  'pivot',
  'purchasedOn',
  'warrantyUntil',
  'status',
  'disposedOn',
  'note',
];

/** 文字数の上限（画面設計 12章） */
const MANAGEMENT_NO_MAX = 30;
const MAKER_MAX = 50;
const MODEL_MAX = 100;
const SERIAL_NO_MAX = 100;
const SIZE_MAX = 20;
const RESOLUTION_MAX = 20;
const NOTE_MAX = 500;

/** 日付の形（年は4桁） */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 登録のときの、最初の値（種別は未選択、昇降・ピボットは未設定、管理状態は管理中） */
export function emptyValues(): EquipmentFormValues {
  return {
    managementNo: '',
    categoryId: '',
    maker: '',
    model: '',
    serialNo: '',
    size: '',
    resolution: '',
    heightAdjustable: 'unset',
    pivot: 'unset',
    purchasedOn: '',
    warrantyUntil: '',
    status: 'MANAGED',
    disposedOn: '',
    note: '',
  };
}

function triStateOf(value: boolean | null): TriState {
  if (value === null) {
    return 'unset';
  }
  return value ? 'yes' : 'no';
}

function boolOf(value: TriState): boolean | null {
  if (value === 'unset') {
    return null;
  }
  return value === 'yes';
}

/** 編集のときの、最初の値（C-02 の値。備品の種別が選択肢（K-01）になければ、種別は未選択。詳細設計 S-09 10章 No.8） */
export function valuesFromDetail(detail: EquipmentDetailResponse, categories: CategoryOptionResponse[]): EquipmentFormValues {
  const categoryExists = categories.some((c) => c.id === detail.categoryId);
  return {
    managementNo: detail.managementNo,
    categoryId: categoryExists ? String(detail.categoryId) : '',
    maker: detail.maker ?? '',
    model: detail.model ?? '',
    serialNo: detail.serialNo ?? '',
    size: detail.size ?? '',
    resolution: detail.resolution ?? '',
    heightAdjustable: triStateOf(detail.heightAdjustable),
    pivot: triStateOf(detail.pivot),
    purchasedOn: detail.purchasedOn ?? '',
    warrantyUntil: detail.warrantyUntil ?? '',
    status: detail.status,
    disposedOn: detail.disposedOn ?? '',
    note: detail.note ?? '',
  };
}

/** 前後の空白を取り除く。空なら null（サーバーも同じに直す。C-03 の2.3） */
function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function dateOrNull(value: string): string | null {
  return value === '' ? null : value;
}

/** C-03 に送る値（詳細設計 S-09 7章）。種別は選んであること（入力チェックのあと） */
export function toCreateRequest(values: EquipmentFormValues): EquipmentCreateRequest {
  return {
    managementNo: values.managementNo.trim(),
    categoryId: Number(values.categoryId),
    maker: textOrNull(values.maker),
    model: textOrNull(values.model),
    serialNo: textOrNull(values.serialNo),
    size: textOrNull(values.size),
    resolution: textOrNull(values.resolution),
    heightAdjustable: boolOf(values.heightAdjustable),
    pivot: boolOf(values.pivot),
    purchasedOn: dateOrNull(values.purchasedOn),
    warrantyUntil: dateOrNull(values.warrantyUntil),
    note: textOrNull(values.note),
  };
}

/** C-04 に送る値（詳細設計 S-09 7章）。廃棄日は、管理状態が廃棄のときだけ送る */
export function toUpdateRequest(values: EquipmentFormValues, version: number): EquipmentUpdateRequest {
  const { managementNo: _managementNo, ...rest } = toCreateRequest(values);
  return {
    ...rest,
    status: values.status,
    disposedOn: values.status === 'DISPOSED' ? dateOrNull(values.disposedOn) : null,
    version,
  };
}

/**
 * 管理番号の最初の1文字（大文字に直したもの）と同じ頭文字の種別の id を返す。なければ null（種別を変えない）。
 * 登録のときだけ使う（詳細設計 S-09 5章「種別の自動選択」）
 */
export function categoryIdByManagementNo(managementNo: string, categories: CategoryOptionResponse[]): string | null {
  const first = managementNo.trim().charAt(0).toUpperCase();
  if (first === '') {
    return null;
  }
  const found = categories.find((c) => c.initial === first);
  return found ? String(found.id) : null;
}

/** 入力を変えたか（画面を開いたときの最初の値と、今の入力がすべて同じかどうか） */
export function isChanged(initial: EquipmentFormValues, current: EquipmentFormValues): boolean {
  return FIELD_NAMES.some((name) => initial[name] !== current[name]);
}

/** 入力チェックの条件 */
export type ValidateOptions = {
  /** 登録なら true（管理番号を確かめる） */
  isCreate: boolean;
  /** 日本時間の今日（「2026-11-25」の形） */
  today: string;
  /** 編集する備品の貸出状態（登録のときは null） */
  loanStatus: LoanStatus | null;
  /** 日付として読めない入力があるか（入力欄の validity.badInput） */
  unreadable: UnreadableDates;
};

/** 日付として読めない入力か、「2026-11-25」の形でない入力か */
function isUnreadableDate(values: EquipmentFormValues, name: DateFieldName, unreadable: UnreadableDates): boolean {
  const value = values[name];
  return unreadable[name] === true || (value !== '' && !DATE_PATTERN.test(value));
}

/** 入力チェック（詳細設計 S-09 4章。メッセージは画面設計 12章の文のまま）。誤りのある欄をすべて返す */
export function validate(values: EquipmentFormValues, options: ValidateOptions): FormErrors {
  const { isCreate, today, loanStatus, unreadable } = options;
  const errors: FormErrors = {};

  if (isCreate) {
    const managementNo = values.managementNo.trim();
    if (managementNo === '') {
      errors.managementNo = '管理番号を入力してください';
    } else if (managementNo.length > MANAGEMENT_NO_MAX) {
      errors.managementNo = '管理番号は30文字以内で入力してください';
    }
  }
  if (values.categoryId === '') {
    errors.categoryId = '種別を選んでください';
  }
  if (values.maker.trim().length > MAKER_MAX) {
    errors.maker = 'メーカーは50文字以内で入力してください';
  }
  if (values.model.trim().length > MODEL_MAX) {
    errors.model = 'モデルは100文字以内で入力してください';
  }
  if (values.serialNo.trim().length > SERIAL_NO_MAX) {
    errors.serialNo = 'シリアルNoは100文字以内で入力してください';
  }
  if (values.size.trim().length > SIZE_MAX) {
    errors.size = 'サイズは20文字以内で入力してください';
  }
  if (values.resolution.trim().length > RESOLUTION_MAX) {
    errors.resolution = '解像度は20文字以内で入力してください';
  }
  if (values.note.trim().length > NOTE_MAX) {
    errors.note = '備考は500文字以内で入力してください';
  }

  // 日付。日付として読めない入力は、その欄の誤りの文を出す（10章 No.20）
  const purchasedUnreadable = isUnreadableDate(values, 'purchasedOn', unreadable);
  const purchasedValid = values.purchasedOn !== '' && !purchasedUnreadable;
  if (purchasedUnreadable || (purchasedValid && values.purchasedOn > today)) {
    errors.purchasedOn = '購入日は今日以前の日付を入力してください';
  }
  if (
    isUnreadableDate(values, 'warrantyUntil', unreadable) ||
    (values.warrantyUntil !== '' && purchasedValid && values.warrantyUntil < values.purchasedOn)
  ) {
    errors.warrantyUntil = '保証期日は購入日以降の日付を入力してください';
  }

  // 管理状態・廃棄日（編集のときだけ）
  if (!isCreate && values.status === 'DISPOSED') {
    if (loanStatus === 'LENT') {
      errors.status = '貸出中の備品は廃棄にできません。先に返却を登録してください';
    }
    const disposedUnreadable = isUnreadableDate(values, 'disposedOn', unreadable);
    if (disposedUnreadable) {
      errors.disposedOn = '廃棄日は今日以前の日付を入力してください';
    } else if (values.disposedOn === '') {
      errors.disposedOn = '廃棄日を入力してください';
    } else if (values.disposedOn > today) {
      errors.disposedOn = '廃棄日は今日以前の日付を入力してください';
    } else if (purchasedValid && values.disposedOn < values.purchasedOn) {
      errors.disposedOn = '廃棄日は購入日以降の日付を入力してください';
    }
  }

  return errors;
}
