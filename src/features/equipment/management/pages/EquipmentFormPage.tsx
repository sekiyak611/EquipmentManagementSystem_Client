// S-09 備品登録・編集（画面設計 12章、詳細設計 equipment/management/S-09_備品登録・編集.md）。PCで使う画面（画面一覧 7章）。
// 登録（/equipment/new）と編集（/equipment/:id/edit）で、同じページを使う。
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useParams } from 'react-router';
import { useApi } from '../../../../common/api/useApi';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ApiErrorPage, ErrorPage } from '../../../../common/components/ErrorPage';
import { getCategoryOptions, getEquipment } from '../api';
import { EquipmentForm } from '../components/EquipmentForm';
import type { EquipmentDetailResponse } from '../types';

/** 登録を開ける権限項目（データ設計 5.3「備品を登録する」） */
const EQUIPMENT_CREATE = 'EQUIPMENT_CREATE';
/** 編集を開ける権限項目（データ設計 5.3「備品を編集する」） */
const EQUIPMENT_UPDATE = 'EQUIPMENT_UPDATE';
/** 備品の id として読める形（正の整数。18桁まで。詳細設計 S-09 の6章） */
const ID_PATTERN = /^[1-9]\d{0,17}$/;

export function EquipmentFormPage() {
  const { me } = useAuth();
  const { id: idParam } = useParams();
  const isEdit = idParam !== undefined;
  if (!hasPermission(me, isEdit ? EQUIPMENT_UPDATE : EQUIPMENT_CREATE)) {
    // 権限がない人には、S-19（権限がない）を出す。K-01・C-02 は呼ばない
    return <ErrorPage kind="forbidden" />;
  }
  if (isEdit && !ID_PATTERN.test(idParam)) {
    // 数でない id は、見つからないのと同じに見せる。API は呼ばない
    return <ErrorPage kind="notFound" />;
  }
  return <EquipmentFormLoader key={idParam ?? 'new'} id={isEdit ? Number(idParam) : null} />;
}

/** 種別の選択肢（K-01）と、編集する備品（C-02）を読んでから、入力欄を出す */
function EquipmentFormLoader({ id }: { id: number | null }) {
  const { data: categories, error: categoriesError } = useApi(() => getCategoryOptions(), []);
  const { data: equipment, error: equipmentError } = useApi<EquipmentDetailResponse | null>(
    () => (id === null ? Promise.resolve(null) : getEquipment(id)),
    [id],
  );

  // 画面を開いて読み込むのに失敗したら、S-19 を出す（common.md 11.10。403 は権限がない、404 は見つからない）
  const loadError = categoriesError ?? equipmentError;
  if (loadError) {
    return <ApiErrorPage error={loadError} />;
  }

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography variant="h5" component="h1">
        備品登録・編集
      </Typography>
      {categories === null || (id !== null && equipment === null) ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress />
        </Box>
      ) : (
        <EquipmentForm equipment={equipment} categories={categories} />
      )}
    </Stack>
  );
}
