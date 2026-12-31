// S-17 権限登録・編集（画面設計 20章、詳細設計 role/S-17_権限登録・編集.md）。PCで使う画面（画面一覧 7章）
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useParams } from 'react-router';
import { useApi } from '../../../common/api/useApi';
import { useAuth } from '../../../common/auth/AuthProvider';
import { hasPermission } from '../../../common/auth/permissions';
import { ApiErrorPage, ErrorPage } from '../../../common/components/ErrorPage';
import { getPermissions, getRole } from '../api';
import { RoleForm } from '../components/RoleForm';
import type { RoleDetailResponse } from '../types';

/** この画面を開ける権限項目（データ設計 5.3「権限を管理する」） */
const PERMISSION_MANAGE = 'PERMISSION_MANAGE';
/** URL の id の形（正の整数） */
const ID_PATTERN = /^[1-9]\d{0,17}$/;

export function RoleFormPage() {
  const { me } = useAuth();
  const { id: idParam } = useParams();
  if (!hasPermission(me, PERMISSION_MANAGE)) {
    // 権限がない人には、S-19（権限がない）を出す。H-02・H-06 は呼ばない
    return <ErrorPage kind="forbidden" />;
  }
  if (idParam !== undefined && !ID_PATTERN.test(idParam)) {
    // 数でない id は、見つからないのと同じに見せる。API は呼ばない
    return <ErrorPage kind="notFound" />;
  }
  return <RoleFormLoader key={idParam ?? 'new'} id={idParam === undefined ? null : Number(idParam)} />;
}

/** 権限項目の一覧（H-06）と、編集する権限（H-02）を読んでから、入力欄を出す */
function RoleFormLoader({ id }: { id: number | null }) {
  const { data: permissions, error: permissionsError } = useApi(() => getPermissions(), []);
  const { data: role, error: roleError } = useApi<RoleDetailResponse | null>(
    () => (id === null ? Promise.resolve(null) : getRole(id)),
    [id],
  );

  // 画面を開いて読み込むのに失敗したら、S-19 を出す（common.md 11.10。403 は権限がない、404 は見つからない）
  const loadError = permissionsError ?? roleError;
  if (loadError) {
    return <ApiErrorPage error={loadError} />;
  }

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography variant="h5" component="h1">
        権限登録・編集
      </Typography>
      {permissions === null || (id !== null && role === null) ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress data-testid="role-form-loading" />
        </Box>
      ) : (
        <RoleForm role={role} permissions={permissions} />
      )}
    </Stack>
  );
}
