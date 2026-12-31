// S-17 の入力欄とボタン（画面設計 20章、詳細設計 role/S-17_権限登録・編集.md）
import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useNavigate } from 'react-router';
import { ApiError } from '../../../common/api/client';
import { useAuth } from '../../../common/auth/AuthProvider';
import { getMe } from '../../../common/auth/authApi';
import { ConfirmDialog } from '../../../common/components/ConfirmDialog';
import { useMessage } from '../../../common/components/MessageProvider';
import { SubmitButton } from '../../../common/components/SubmitButton';
import { createRole, deleteRole, updateRole } from '../api';
import type { PermissionResponse, RoleDetailResponse } from '../types';
import { PermissionCheckboxGroups } from './PermissionCheckboxGroups';
import {
  initialValuesOf,
  isChanged,
  toRequest,
  validate,
  type RoleFormErrors,
  type RoleFormValues,
} from './roleFormValues';

/** キャンセルの確認の文（S-09 と同じ文。詳細設計 S-17 の10章 No.3） */
const CANCEL_CONFIRM_TITLE = '入力した内容は保存されません。よろしいですか？';

type RoleFormProps = {
  /** 編集する権限。null なら登録 */
  role: RoleDetailResponse | null;
  /** 権限項目の一覧（H-06） */
  permissions: PermissionResponse[];
};

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError(0, String(e), null);
}

export function RoleForm({ role, permissions }: RoleFormProps) {
  const isEdit = role !== null;
  const navigate = useNavigate();
  const message = useMessage();
  const { setMe } = useAuth();

  // 画面を開いたときの最初の値（「キャンセル」で、入力を変えたかを調べるのに使う）
  const [initialValues] = useState<RoleFormValues>(() => initialValuesOf(role));
  const [values, setValues] = useState<RoleFormValues>(initialValues);
  const [errors, setErrors] = useState<RoleFormErrors>({});
  // 処理中は、ほかのボタンも押せなくする（詳細設計 S-17 の5章）
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const busy = submitting || deleting;

  const setField = <K extends keyof RoleFormValues>(name: K, value: RoleFormValues[K]) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    // 直したら、その欄の誤りの文は消す
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const goToList = () => {
    navigate('/roles');
  };

  /** 保存した権限が自分の権限だったときに、メニューとボタンをすぐ合わせる（詳細設計 S-17 の5章） */
  const refreshMe = () => {
    getMe()
      .then(setMe)
      // 読み直せないときは、何も出さず、前の情報のままにする（ログインが切れていれば、次の API がログイン画面に移す）
      .catch(() => undefined);
  };

  const handleSubmit = async () => {
    message.clear();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const request = toRequest(values);
    setSubmitting(true);
    try {
      const saved = role
        ? await updateRole(role.id, { ...request, version: role.version })
        : await createRole(request);
      message.success(`${isEdit ? '保存' : '登録'}しました（${saved.name}）`);
      goToList();
      if (isEdit) {
        // 移ったあとで読み直す（この画面が、権限がない画面に一瞬変わらないように）
        refreshMe();
      }
    } catch (e) {
      const error = toApiError(e);
      if (error.status === 401) {
        // ログイン画面へは、common/api が移す
        return;
      }
      const fieldMessages = error.fieldMessages();
      const mapped: RoleFormErrors = {
        name: fieldMessages.name,
        permissionCodes: fieldMessages.permissionCodes,
      };
      if (error.status === 400 && (mapped.name || mapped.permissionCodes)) {
        // 入力の誤り（名前の重なりなど）：入力欄のすぐ下に出す
        setErrors(mapped);
      } else {
        // 400（そのほか）・403・404・409・503・500：赤の帯。入力した値は消さない
        message.error(error.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOpen = () => {
    message.clear();
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!role) {
      return;
    }
    setDeleting(true);
    try {
      await deleteRole(role.id);
      setDeleteDialogOpen(false);
      message.success(`削除しました（${role.name}）`);
      // 「戻る」で、削除した権限の編集画面に戻らないよう、履歴は置き換える
      navigate('/roles', { replace: true });
    } catch (e) {
      const error = toApiError(e);
      // 帯がダイアログの後ろに隠れないように、閉じてから出す
      setDeleteDialogOpen(false);
      if (error.status !== 401) {
        message.error(error.message);
      }
    } finally {
      setDeleting(false);
    }
  };

  /** 削除の返事を待っている間は閉じない（閉じても削除は止まらないため） */
  const handleDeleteCancel = () => {
    if (!deleting) {
      setDeleteDialogOpen(false);
    }
  };

  const handleCancel = () => {
    if (isChanged(initialValues, values)) {
      setCancelDialogOpen(true);
    } else {
      goToList();
    }
  };

  return (
    <>
      {/* Enter キーでも送れるよう form にする。送信は SubmitButton が行う */}
      <form noValidate onSubmit={(e: FormEvent) => e.preventDefault()}>
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <TextField
            label="権限の名前"
            required
            value={values.name}
            onChange={(e) => setField('name', e.target.value)}
            error={Boolean(errors.name)}
            helperText={errors.name}
            fullWidth
            sx={{ maxWidth: 480 }}
            autoFocus={!isEdit}
          />
          <PermissionCheckboxGroups
            permissions={permissions}
            selected={values.permissionCodes}
            onChange={(codes) => setField('permissionCodes', codes)}
            error={errors.permissionCodes}
          />
          <Stack direction="row" spacing={2}>
            <SubmitButton type="submit" onClick={handleSubmit} disabled={deleting}>
              {isEdit ? '保存する' : '登録する'}
            </SubmitButton>
            {isEdit && (
              <Button variant="outlined" color="error" onClick={handleDeleteOpen} disabled={busy}>
                削除
              </Button>
            )}
            <Button onClick={handleCancel} disabled={busy}>
              キャンセル
            </Button>
          </Stack>
        </Stack>
      </form>
      {role && (
        <ConfirmDialog
          open={deleteDialogOpen}
          title={`${role.name}を削除します。`}
          message=""
          confirmLabel="削除する"
          onConfirm={handleDelete}
          onCancel={handleDeleteCancel}
        />
      )}
      <ConfirmDialog
        open={cancelDialogOpen}
        title={CANCEL_CONFIRM_TITLE}
        message=""
        confirmLabel="はい"
        onConfirm={() => {
          setCancelDialogOpen(false);
          goToList();
        }}
        onCancel={() => setCancelDialogOpen(false)}
      />
    </>
  );
}
