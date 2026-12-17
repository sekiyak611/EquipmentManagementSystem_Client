// S-08 備品詳細（画面設計 11章、詳細設計 equipment/management/S-08_備品詳細.md）。PCを前提に作り、スマートフォンでも崩れない（画面一覧 7章）。
import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useLocation, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../../../common/api/client';
import { useApi } from '../../../../common/api/useApi';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ConfirmDialog } from '../../../../common/components/ConfirmDialog';
import { ApiErrorPage, ErrorPage } from '../../../../common/components/ErrorPage';
import { useMessage } from '../../../../common/components/MessageProvider';
import { confirmEquipment, deleteEquipment, getEquipment } from '../api';
import { EquipmentInfo } from '../components/EquipmentInfo';
import { LoanHistory } from '../components/LoanHistory';
import { LoanRegisterDialog } from '../components/LoanRegisterDialog';
import { ReturnRegisterDialog } from '../components/ReturnRegisterDialog';
import { canShowConfirm, canShowLend, canShowReturn } from '../components/equipmentDetailDisplay';
import type { EquipmentDetailResponse, EquipmentLoanResponse } from '../types';

/** 権限項目（機能一覧 4章・権限の対応表） */
const EQUIPMENT_UPDATE = 'EQUIPMENT_UPDATE';
const EQUIPMENT_DELETE = 'EQUIPMENT_DELETE';
const CONFIRM_ALL = 'CONFIRM_ALL';
const LOAN_MANAGE = 'LOAN_MANAGE';
const LOAN_HISTORY_VIEW = 'LOAN_HISTORY_VIEW';
/** 備品の id として読める形（正の整数。18桁まで。詳細設計 S-08 の6章） */
const ID_PATTERN = /^[1-9]\d{0,17}$/;

/** 削除の確認の文（メッセージ一覧 M-043。一字も変えない） */
const DELETE_CONFIRM_MESSAGE =
  'この備品を削除します。誤って登録した備品だけを削除してください。廃棄した備品は、削除ではなく、編集で管理状態を『廃棄』にしてください。';

export function EquipmentDetailPage() {
  const { id: idParam } = useParams();
  if (idParam === undefined || !ID_PATTERN.test(idParam)) {
    // 数でない id は、見つからないのと同じに見せる。API は呼ばない
    return <ErrorPage kind="notFound" />;
  }
  // id は、URL の文字のまま持つ（18桁の id は、数にすると丸まって、別の id になるため。障害 ZPOP-463）
  return <EquipmentDetailLoader key={idParam} id={idParam} />;
}

/** 失敗したあとの画面の動き（9.2、10章 No.21）。keep＝ダイアログは開いたまま、close＝閉じる、refresh＝閉じて最新にする */
function followUpOf(error: ApiError): 'keep' | 'close' | 'refresh' {
  if (error.status === 0 || error.status >= 500) {
    return 'keep';
  }
  return error.status === 403 ? 'close' : 'refresh';
}

/** 備品1件と貸出履歴（C-02）を読んでから、画面を出す */
function EquipmentDetailLoader({ id }: { id: string }) {
  const { data, loading, error, reload } = useApi(() => getEquipment(id), [id]);

  // 読み直しの段階。useApi の loading が true になるのは、reload() の1回あとなので、その間も操作のボタンを押せなくする（S-07 の10章 No.23）
  const [refreshPhase, setRefreshPhase] = useState<'idle' | 'waiting' | 'loading'>('idle');
  useEffect(() => {
    if (refreshPhase === 'waiting' && loading) {
      setRefreshPhase('loading');
    } else if (refreshPhase === 'loading' && !loading) {
      setRefreshPhase('idle');
    }
  }, [refreshPhase, loading]);
  /** 画面を最新にする：C-02 を読み直す */
  const refresh = () => {
    setRefreshPhase('waiting');
    reload();
  };

  // 画面を開いて読み込むのに失敗したら（読み直しも）、S-19 を出す（common.md 11.10）
  if (error) {
    return <ApiErrorPage error={error} />;
  }
  if (data === null) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
        <CircularProgress />
      </Box>
    );
  }
  return <EquipmentDetail equipmentId={id} equipment={data} refreshing={refreshPhase !== 'idle'} refresh={refresh} />;
}

type EquipmentDetailProps = {
  /** URL の id（文字のまま。API のパスと「編集」の移り先には、応答の equipment.id ではなく、これを使う。数にすると大きい id が丸まるため） */
  equipmentId: string;
  equipment: EquipmentDetailResponse;
  /** 読み直し中か（操作のボタンを押せなくする） */
  refreshing: boolean;
  refresh: () => void;
};

function EquipmentDetail({ equipmentId, equipment, refreshing, refresh }: EquipmentDetailProps) {
  const { me } = useAuth();
  const message = useMessage();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  // 境目は 600px（MUI の sm。common.md 11.4）
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // 「確認した」「削除」を送っている最中か
  const [busy, setBusy] = useState(false);
  const [lendOpen, setLendOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  // 削除の確認の段階。warning のときは、サーバーが返した警告の文も持つ（5章 No.10〜13）
  const [deleteStage, setDeleteStage] = useState<'closed' | 'confirm' | 'warning'>('closed');
  const [warningMessage, setWarningMessage] = useState('');
  const locked = busy || refreshing;
  // 閉じる動きの間、確認の文とボタンの名前が切り替わらないよう、閉じる直前の段階を覚えておく
  const shownDeleteStage = useRef<'confirm' | 'warning'>('confirm');
  if (deleteStage !== 'closed') {
    shownDeleteStage.current = deleteStage;
  }

  const hasLoanManage = hasPermission(me, LOAN_MANAGE);

  /** 前の画面に戻る。前の画面がなければ（この画面のアドレスを直接開いたとき）、S-07 に移る（5章 No.2） */
  const goBack = () => {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/equipment');
    }
  };

  /** 操作の失敗を、赤の帯に出す。401 は common/api がログイン画面に移す。あとの動きを followUpOf で決めて返す（9.2）。401 は何もしないので null */
  const showFailure = (error: ApiError): 'keep' | 'close' | 'refresh' | null => {
    if (error.status === 401) {
      return null;
    }
    message.error(error.message);
    return followUpOf(error);
  };

  const handleConfirm = async () => {
    message.clear();
    setBusy(true);
    try {
      await confirmEquipment(equipmentId);
      message.success(`確認しました（${equipment.managementNo}）`);
      refresh();
    } catch (e) {
      const follow = showFailure(e instanceof ApiError ? e : new ApiError(0, String(e), null));
      // 管理中でなくなった・備品がない：画面を最新にする。403・500・つながらない：そのまま
      if (follow === 'refresh') {
        refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLendFailed = (error: ApiError) => {
    const follow = showFailure(error);
    if (follow !== null && follow !== 'keep') {
      setLendOpen(false);
      if (follow === 'refresh') {
        refresh();
      }
    }
  };
  const handleLendRegistered = (loan: EquipmentLoanResponse) => {
    setLendOpen(false);
    message.success(`貸出を登録しました（${loan.managementNo}）`);
    refresh();
  };
  const handleReturnFailed = (error: ApiError) => {
    const follow = showFailure(error);
    if (follow !== null && follow !== 'keep') {
      setReturnOpen(false);
      if (follow === 'refresh') {
        refresh();
      }
    }
  };
  const handleReturnRegistered = (loan: EquipmentLoanResponse) => {
    setReturnOpen(false);
    message.success(`返却を登録しました（${loan.managementNo}）`);
    refresh();
  };

  /** 削除の確認ダイアログで「削除する」、警告のダイアログで「それでも削除する」を押したとき（5章 No.11・12） */
  const handleDelete = async () => {
    setBusy(true);
    try {
      const result = await deleteEquipment(equipmentId, deleteStage === 'warning');
      if (result === null || result.warning !== true) {
        setDeleteStage('closed');
        message.success(`削除しました（${equipment.managementNo}）`);
        // 戻るで、削除した備品の画面に戻らないよう、履歴は置き換える（8章 No.4）
        navigate('/equipment', { replace: true });
      } else {
        // 警告：削除はしていない。ダイアログを開いたまま、文を警告に入れ替える
        setWarningMessage(result.messages.join(' '));
        setDeleteStage('warning');
      }
    } catch (e) {
      const follow = showFailure(e instanceof ApiError ? e : new ApiError(0, String(e), null));
      if (follow !== null && follow !== 'keep') {
        setDeleteStage('closed');
        if (follow === 'refresh') {
          refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  /** 削除のダイアログを閉じる（キャンセル・窓の外）。返事を待っている間は閉じない（10章 No.22） */
  const handleDeleteCancel = () => {
    if (!busy) {
      setDeleteStage('closed');
    }
  };

  const canEdit = hasPermission(me, EQUIPMENT_UPDATE);
  const canDelete = hasPermission(me, EQUIPMENT_DELETE);

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Box>
        <Button variant="text" onClick={goBack} sx={{ minHeight: 44 }}>
          &lt; 備品一覧に戻る
        </Button>
      </Box>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' } }}
      >
        <Typography variant="h5" component="h1" sx={{ overflowWrap: 'anywhere' }}>
          {equipment.managementNo}　{equipment.categoryName}
        </Typography>
        {(canEdit || canDelete) && (
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            {canEdit && (
              <Button
                variant="outlined"
                disabled={locked}
                onClick={() => navigate(`/equipment/${equipmentId}/edit`)}
                sx={{ minHeight: 44 }}
              >
                編集
              </Button>
            )}
            {canDelete && (
              <Button
                variant="outlined"
                color="error"
                disabled={locked}
                onClick={() => {
                  message.clear();
                  setDeleteStage('confirm');
                }}
                sx={{ minHeight: 44 }}
              >
                削除
              </Button>
            )}
          </Stack>
        )}
      </Stack>

      <EquipmentInfo
        equipment={equipment}
        showConfirm={canShowConfirm(equipment, hasPermission(me, CONFIRM_ALL))}
        showLend={canShowLend(equipment, hasLoanManage)}
        showReturn={canShowReturn(equipment, hasLoanManage)}
        locked={locked}
        onConfirm={handleConfirm}
        onLend={() => {
          message.clear();
          setLendOpen(true);
        }}
        onReturn={() => {
          message.clear();
          setReturnOpen(true);
        }}
      />

      <LoanHistory
        loans={equipment.loans}
        isMobile={isMobile}
        showViewAll={hasPermission(me, LOAN_HISTORY_VIEW)}
        locked={locked}
        onViewAll={() => navigate(`/loans?managementNo=${encodeURIComponent(equipment.managementNo)}`)}
      />

      {/* 開いているときだけ出す（開くたびに作り直す。入力欄を最初の値に戻すため） */}
      {lendOpen && (
        <LoanRegisterDialog
          equipmentId={equipmentId}
          equipment={equipment}
          onClose={() => setLendOpen(false)}
          onRegistered={handleLendRegistered}
          onFailed={handleLendFailed}
        />
      )}
      {returnOpen && (
        <ReturnRegisterDialog
          equipmentId={equipmentId}
          equipment={equipment}
          onClose={() => setReturnOpen(false)}
          onRegistered={handleReturnRegistered}
          onFailed={handleReturnFailed}
        />
      )}
      <ConfirmDialog
        open={deleteStage !== 'closed'}
        title={shownDeleteStage.current === 'warning' ? warningMessage : DELETE_CONFIRM_MESSAGE}
        message=""
        confirmLabel={shownDeleteStage.current === 'warning' ? 'それでも削除する' : '削除する'}
        onConfirm={handleDelete}
        onCancel={handleDeleteCancel}
      />
    </Stack>
  );
}
