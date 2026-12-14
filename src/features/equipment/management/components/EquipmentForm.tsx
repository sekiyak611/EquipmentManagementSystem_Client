// S-09 備品登録・編集の入力欄とボタン（画面設計 12章、詳細設計 equipment/management/S-09_備品登録・編集.md 2〜9章）。
// 登録と編集で同じ部品を使う。画面ページが、備品を読み込んでから出す（最初の値は、出したときに決まる）。
import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../../../common/api/client';
import { ConfirmDialog } from '../../../../common/components/ConfirmDialog';
import { useMessage } from '../../../../common/components/MessageProvider';
import { SubmitButton } from '../../../../common/components/SubmitButton';
import { EMPTY, formatDate, todayInJapanIso } from '../../../../common/format/format';
import { createEquipment, updateEquipment } from '../api';
import type { CategoryOptionResponse, EquipmentDetailResponse, EquipmentStatus } from '../types';
import {
  categoryIdByManagementNo,
  emptyValues,
  FIELD_NAMES,
  isChanged,
  toCreateRequest,
  toUpdateRequest,
  valuesFromDetail,
  validate,
  type DateFieldName,
  type EquipmentFormValues,
  type FieldName,
  type FormErrors,
  type TriState,
} from './equipmentFormValues';

/** 日付の入力欄が受け取れる、いちばん後ろの日（年は4桁。詳細設計 S-09 の4章） */
const DATE_MAX = '9999-12-31';

/** 管理状態の選択肢（画面設計 12章：管理中／廃棄／不明） */
const STATUS_OPTIONS: { value: EquipmentStatus; label: string }[] = [
  { value: 'MANAGED', label: '管理中' },
  { value: 'DISPOSED', label: '廃棄' },
  { value: 'MISSING', label: '不明' },
];

/** 昇降・ピボットの選択肢（画面設計 12章：未設定／あり／なし） */
const TRI_STATE_OPTIONS: { value: TriState; label: string }[] = [
  { value: 'unset', label: '未設定' },
  { value: 'yes', label: 'あり' },
  { value: 'no', label: 'なし' },
];

/** キャンセルの確認の文（画面設計 12章） */
const CANCEL_CONFIRM_TITLE = '入力した内容は保存されません。よろしいですか？';

type EquipmentFormProps = {
  /** 編集する備品。null なら登録 */
  equipment: EquipmentDetailResponse | null;
  /** 種別の選択肢（K-01） */
  categories: CategoryOptionResponse[];
};

/** 表示だけの項目（管理番号の編集、管理状態の登録、最終確認日） */
function ReadOnlyField({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography data-testid={testId}>{children}</Typography>
    </Box>
  );
}

export function EquipmentForm({ equipment, categories }: EquipmentFormProps) {
  const isEdit = equipment !== null;
  const navigate = useNavigate();
  const location = useLocation();
  const message = useMessage();

  // 画面を開いたときの最初の値（「キャンセル」で、入力を変えたかを調べるのに使う）
  const [initialValues] = useState<EquipmentFormValues>(() =>
    equipment ? valuesFromDetail(equipment, categories) : emptyValues(),
  );
  const [values, setValues] = useState<EquipmentFormValues>(initialValues);
  const [errors, setErrors] = useState<FormErrors>({});
  // 種別を人が手で選んだか。選んだあとは、管理番号を直しても、種別を自動で選び直さない（S-09 の5章）
  const [categoryChosenByHand, setCategoryChosenByHand] = useState(false);
  // 処理中は「キャンセル」を押せなくする（二重押しは SubmitButton が防ぐ。S-09 の10章 No.15・21）
  const [submitting, setSubmitting] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  // 日付の入力欄。日付として読めない入力（途中まで入れた、など）を、押したときに読むため（S-09 の4章）
  const purchasedOnRef = useRef<HTMLInputElement>(null);
  const warrantyUntilRef = useRef<HTMLInputElement>(null);
  const disposedOnRef = useRef<HTMLInputElement>(null);

  const setField = <K extends FieldName>(name: K, value: EquipmentFormValues[K]) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    // 直したら、その欄の誤りの文は消す（S-09 の10章 No.13）
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleManagementNoChange = (value: string) => {
    setField('managementNo', value);
    // 登録のときだけ、頭文字が同じ種別を自動で選ぶ（人が手で選んだあとは選ばない）
    if (!isEdit && !categoryChosenByHand) {
      const found = categoryIdByManagementNo(value, categories);
      if (found !== null) {
        setField('categoryId', found);
      }
    }
  };

  const handleCategoryChange = (value: string) => {
    setCategoryChosenByHand(true);
    setField('categoryId', value);
  };

  const handleStatusChange = (value: EquipmentStatus) => {
    setValues((prev) => ({ ...prev, status: value, disposedOn: value === 'DISPOSED' ? prev.disposedOn : '' }));
    setErrors((prev) => ({ ...prev, status: undefined, disposedOn: value === 'DISPOSED' ? prev.disposedOn : undefined }));
    // 廃棄以外にしたら、入れかけの廃棄日も消す（画面設計 12章）
    if (value !== 'DISPOSED' && disposedOnRef.current) {
      disposedOnRef.current.value = '';
    }
  };

  /** 前の画面に戻る。前の画面がなければ（この画面のアドレスを直接開いたとき）、登録は S-07、編集は S-08（S-09 の8章） */
  const goBack = () => {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate(isEdit ? `/equipment/${equipment.id}` : '/equipment');
    }
  };

  const handleCancel = () => {
    // 日付を途中まで入れただけの欄は、値が空のまま（入力欄の validity.badInput）なので、それも「変えた」に数える
    const partialDate = [purchasedOnRef, warrantyUntilRef, disposedOnRef].some((r) => r.current?.validity.badInput === true);
    if (partialDate || isChanged(initialValues, values)) {
      setCancelDialogOpen(true);
    } else {
      goBack();
    }
  };

  const handleSubmit = async () => {
    // 押したら、前の帯を消す
    message.clear();
    const unreadable: Partial<Record<DateFieldName, boolean>> = {
      purchasedOn: purchasedOnRef.current?.validity.badInput === true,
      warrantyUntil: warrantyUntilRef.current?.validity.badInput === true,
      disposedOn: disposedOnRef.current?.validity.badInput === true,
    };
    const found = validate(values, {
      isCreate: !isEdit,
      today: todayInJapanIso(),
      loanStatus: equipment?.loanStatus ?? null,
      unreadable,
    });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    setSubmitting(true);
    try {
      const saved = equipment
        ? await updateEquipment(equipment.id, toUpdateRequest(values, equipment.version))
        : await createEquipment(toCreateRequest(values));
      message.success(`${isEdit ? '保存' : '登録'}しました（${saved.managementNo}）`);
      navigate(`/equipment/${saved.id}`);
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      if (error.status === 401) {
        // ログイン画面へは、common/api が移す
        return;
      }
      const fieldMessages = error.fieldMessages();
      const mapped: FormErrors = {};
      for (const name of FIELD_NAMES) {
        if (fieldMessages[name]) {
          mapped[name] = fieldMessages[name];
        }
      }
      if (error.status === 400 && Object.keys(mapped).length > 0) {
        // 入力の誤り（管理番号の重なりなど）：入力欄のすぐ下に出す
        setErrors(mapped);
      } else {
        // 400（そのほか）・403・404・409・503・500：赤の帯。入力した値は消さない
        message.error(error.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const textField = (name: 'maker' | 'model' | 'serialNo' | 'size' | 'resolution', label: string, placeholder?: string) => (
    <TextField
      label={label}
      value={values[name]}
      onChange={(e) => setField(name, e.target.value)}
      error={Boolean(errors[name])}
      helperText={errors[name]}
      fullWidth
      // 入力のヒントは、名前の文字が上に上がっているときだけ見える。ヒントのある欄は、最初から上げておく
      slotProps={placeholder ? { htmlInput: { placeholder }, inputLabel: { shrink: true } } : undefined}
    />
  );

  const triStateField = (name: 'heightAdjustable' | 'pivot', label: string) => (
    <TextField
      select
      label={label}
      value={values[name]}
      onChange={(e) => setField(name, e.target.value as TriState)}
      error={Boolean(errors[name])}
      helperText={errors[name]}
      fullWidth
    >
      {TRI_STATE_OPTIONS.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );

  const dateField = (
    name: DateFieldName,
    label: string,
    inputRef: RefObject<HTMLInputElement | null>,
    options?: { required?: boolean; disabled?: boolean },
  ) => (
    <TextField
      label={label}
      type="date"
      value={values[name]}
      onChange={(e) => setField(name, e.target.value)}
      error={Boolean(errors[name])}
      helperText={errors[name]}
      inputRef={inputRef}
      required={options?.required}
      disabled={options?.disabled}
      fullWidth
      // 途中まで入れた状態では onChange が呼ばれないことがあるので、onInput でも誤りの文を消す
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: { max: DATE_MAX, onInput: () => setErrors((prev) => ({ ...prev, [name]: undefined })) },
      }}
    />
  );

  return (
    <>
      {/* Enter キーでも送れるよう form にする。送信は SubmitButton が行う（S-09 の10章 No.21） */}
      <form noValidate onSubmit={(e: FormEvent) => e.preventDefault()}>
        <Grid container spacing={2} sx={{ maxWidth: 720 }}>
          <Grid size={12}>
            {isEdit ? (
              <ReadOnlyField label="管理番号" testId="management-no-view">
                {values.managementNo}
              </ReadOnlyField>
            ) : (
              <TextField
                label="管理番号"
                required
                value={values.managementNo}
                onChange={(e) => handleManagementNoChange(e.target.value)}
                error={Boolean(errors.managementNo)}
                helperText={errors.managementNo}
                fullWidth
                autoFocus
              />
            )}
          </Grid>
          <Grid size={12}>
            <TextField
              select
              required
              label="種別"
              value={values.categoryId}
              onChange={(e) => handleCategoryChange(e.target.value)}
              error={Boolean(errors.categoryId)}
              helperText={errors.categoryId}
              fullWidth
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            >
              <MenuItem value="">選んでください</MenuItem>
              {categories.map((c) => (
                <MenuItem key={c.id} value={String(c.id)}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{textField('maker', 'メーカー')}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{textField('model', 'モデル')}</Grid>
          <Grid size={12}>{textField('serialNo', 'シリアルNo')}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{textField('size', 'サイズ', '24インチ')}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{textField('resolution', '解像度', '1920×1080')}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{triStateField('heightAdjustable', '昇降')}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{triStateField('pivot', 'ピボット')}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{dateField('purchasedOn', '購入日', purchasedOnRef)}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{dateField('warrantyUntil', '保証期日', warrantyUntilRef)}</Grid>
          <Grid size={12}>
            {isEdit ? (
              <TextField
                select
                required
                label="管理状態"
                value={values.status}
                onChange={(e) => handleStatusChange(e.target.value as EquipmentStatus)}
                error={Boolean(errors.status)}
                helperText={errors.status}
                fullWidth
              >
                {STATUS_OPTIONS.map((o) => (
                  <MenuItem key={o.value} value={o.value}>
                    {o.label}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <ReadOnlyField label="管理状態" testId="status-view">
                管理中
              </ReadOnlyField>
            )}
          </Grid>
          {isEdit && (
            <Grid size={12}>
              {dateField('disposedOn', '廃棄日', disposedOnRef, {
                required: values.status === 'DISPOSED',
                disabled: values.status !== 'DISPOSED',
              })}
            </Grid>
          )}
          <Grid size={12}>
            <ReadOnlyField label="最終確認日" testId="last-confirmed-on">
              {isEdit ? formatDate(equipment.lastConfirmedOn) : EMPTY}
            </ReadOnlyField>
          </Grid>
          <Grid size={12}>
            <TextField
              label="備考"
              value={values.note}
              onChange={(e) => setField('note', e.target.value)}
              error={Boolean(errors.note)}
              helperText={errors.note}
              fullWidth
              multiline
              minRows={3}
            />
          </Grid>
          <Grid size={12}>
            <Stack direction="row" spacing={2}>
              <SubmitButton type="submit" onClick={handleSubmit}>
                {isEdit ? '保存する' : '登録する'}
              </SubmitButton>
              <Button onClick={handleCancel} disabled={submitting}>
                キャンセル
              </Button>
            </Stack>
          </Grid>
        </Grid>
      </form>
      <ConfirmDialog
        open={cancelDialogOpen}
        title={CANCEL_CONFIRM_TITLE}
        message=""
        confirmLabel="はい"
        onConfirm={() => {
          setCancelDialogOpen(false);
          goBack();
        }}
        onCancel={() => setCancelDialogOpen(false)}
      />
    </>
  );
}
