// S-16 権限一覧（画面設計 19章、詳細設計 role/S-16_権限一覧.md）。PCで使う画面（画面一覧 7章）
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useNavigate } from 'react-router';
import { useApi } from '../../../common/api/useApi';
import { useAuth } from '../../../common/auth/AuthProvider';
import { hasPermission } from '../../../common/auth/permissions';
import { ApiErrorPage, ErrorPage } from '../../../common/components/ErrorPage';
import { getRoles } from '../api';
import { RoleTable } from '../components/RoleTable';

/** この画面を開ける権限項目（データ設計 5.3「権限を見る」） */
const PERMISSION_VIEW = 'PERMISSION_VIEW';
/** 「＋ 新規登録」と「編集」を出す権限項目（データ設計 5.3「権限を管理する」） */
const PERMISSION_MANAGE = 'PERMISSION_MANAGE';

export function RoleListPage() {
  const { me } = useAuth();
  if (!hasPermission(me, PERMISSION_VIEW)) {
    // 権限がない人には、エラー画面（S-19。権限がない）を出す。一覧（H-01）は読まない（詳細設計 S-16 の6章）
    return <ErrorPage kind="forbidden" />;
  }
  return <RoleList canManage={hasPermission(me, PERMISSION_MANAGE)} />;
}

function RoleList({ canManage }: { canManage: boolean }) {
  const navigate = useNavigate();
  const { data: roles, loading, error } = useApi(() => getRoles(), []);

  // 画面を開いて読み込むのに失敗したら、S-19 を出す（common.md 11.10）
  if (error) {
    return <ApiErrorPage error={error} />;
  }

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h5" component="h1">
          権限一覧
        </Typography>
        {canManage && (
          <Button variant="contained" onClick={() => navigate('/roles/new')}>
            ＋ 新規登録
          </Button>
        )}
      </Stack>
      {loading && !roles ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress data-testid="role-loading" />
        </Box>
      ) : (
        roles && <RoleTable roles={roles} canManage={canManage} onEdit={(role) => navigate(`/roles/${role.id}/edit`)} />
      )}
    </Stack>
  );
}
