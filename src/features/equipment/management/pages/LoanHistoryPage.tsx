// S-10 貸出履歴（画面設計 13章、詳細設計 equipment/management/S-10_貸出履歴.md）。総務が使うPCの画面（画面一覧 7章）。
// 探す条件は、画面のアドレス（URL の ? の後ろ）が持つ。S-07 備品一覧と同じ作り
import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Pagination from '@mui/material/Pagination';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useSearchParams } from 'react-router';
import { ApiError } from '../../../../common/api/client';
import { useApi } from '../../../../common/api/useApi';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ConfirmDialog } from '../../../../common/components/ConfirmDialog';
import { ApiErrorPage, ErrorPage } from '../../../../common/components/ErrorPage';
import { useMessage } from '../../../../common/components/MessageProvider';
import { deleteLoanHistory, getLoanHistory } from '../api';
import { LoanEditDialog } from '../components/LoanEditDialog';
import { LoanHistorySearchForm } from '../components/LoanHistorySearchForm';
import { LoanHistoryTable } from '../components/LoanHistoryTable';
import {
  DEFAULT_CONDITIONS,
  parseSearchParams,
  toSearchParams,
  type LoanHistoryConditions,
  type ReturnStatus,
} from '../components/loanHistoryConditions';
import { CANCEL_CONFIRM_MESSAGE, LENT_RANGE_MESSAGE } from '../components/loanHistoryDisplay';
import type { LoanHistoryItemResponse } from '../types';

/** 権限項目（データ設計 5.3）。LOAN_HISTORY_VIEW：貸出履歴を見る。LOAN_MANAGE：貸出履歴を直す・取り消す */
const LOAN_HISTORY_VIEW = 'LOAN_HISTORY_VIEW';
const LOAN_MANAGE = 'LOAN_MANAGE';

export function LoanHistoryPage() {
  const { me } = useAuth();
  if (!hasPermission(me, LOAN_HISTORY_VIEW)) {
    // 権限がない人には、エラー画面（S-19。権限がない）を出す。一覧（D-01）は読まない（詳細設計 S-10 の6章）
    return <ErrorPage kind="forbidden" />;
  }
  return <LoanHistory canManage={hasPermission(me, LOAN_MANAGE)} />;
}

/** 失敗したあとの画面の動き（9.2）。keep＝ダイアログは開いたまま、close＝閉じる、refresh＝閉じて最新にする */
function followUpOf(error: ApiError): 'keep' | 'close' | 'refresh' {
  if (error.status === 0 || error.status >= 500) {
    return 'keep';
  }
  return error.status === 403 ? 'close' : 'refresh';
}

/** 修正のダイアログの状態。key は開くたびに変え、入力欄を作り直す */
type EditState = { item: LoanHistoryItemResponse; key: number };

function LoanHistory({ canManage }: { canManage: boolean }) {
  const message = useMessage();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawParams = searchParams.toString();

  // 探す条件は URL から読む。決まった値でないものは、その条件だけ最初の値にする
  const conditions: LoanHistoryConditions = useMemo(() => parseSearchParams(searchParams), [searchParams]);
  // 条件を、いつも同じ形にした URL の文字。一覧を読み直すかどうかの目印にもする
  const query = toSearchParams(conditions).toString();

  // URL の条件が決まった値でなかったときは、直した URL に置き換える（履歴は置き換える。5章）
  useEffect(() => {
    if (query !== rawParams) {
      setSearchParams(new URLSearchParams(query), { replace: true });
    }
  }, [query, rawParams, setSearchParams]);

  // 一覧（D-01）。どの条件で読んだかを一緒に持ち、今の条件のものだけを出す
  const { data, loading, error, reload } = useApi(async () => ({ query, response: await getLoanHistory(conditions) }), [query]);
  const list = data && data.query === query ? data.response : null;

  // 読み直しの段階。useApi は読み込み中も前の値を持ち、loading が true になるのも1回遅れるため、
  // 読み直しを頼んでから終わるまで、一覧を隠して、操作を押せなくする（S-07 の10章 No.23 と同じ）
  const [refreshPhase, setRefreshPhase] = useState<'idle' | 'waiting' | 'loading'>('idle');
  useEffect(() => {
    if (refreshPhase === 'waiting' && loading) {
      setRefreshPhase('loading');
    } else if (refreshPhase === 'loading' && !loading) {
      setRefreshPhase('idle');
    }
  }, [refreshPhase, loading]);
  /** 一覧を最新にする：今の探す条件で、D-01 を読み直す */
  const refresh = () => {
    setRefreshPhase('waiting');
    reload();
  };

  // 入力欄の途中の文字。URL の値が変わったとき（戻る・進む・条件をクリア・S-08 から来た）は、欄をその値に合わせる。
  // 「検索」を押さずに状態を変えても、URL の値は変わらないので、書きかけの文字は残る（5章）
  const [managementNoInput, setManagementNoInput] = useState(conditions.managementNo);
  const [borrowerInput, setBorrowerInput] = useState(conditions.borrower);
  const [lentFromInput, setLentFromInput] = useState(conditions.lentFrom);
  const [lentToInput, setLentToInput] = useState(conditions.lentTo);
  const [lentRangeError, setLentRangeError] = useState<string | null>(null);
  useEffect(() => setManagementNoInput(conditions.managementNo), [conditions.managementNo]);
  useEffect(() => setBorrowerInput(conditions.borrower), [conditions.borrower]);
  useEffect(() => {
    setLentFromInput(conditions.lentFrom);
    setLentRangeError(null);
  }, [conditions.lentFrom]);
  useEffect(() => {
    setLentToInput(conditions.lentTo);
    setLentRangeError(null);
  }, [conditions.lentTo]);

  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [editKey, setEditKey] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<LoanHistoryItemResponse | null>(null);
  const locked = busy || refreshPhase !== 'idle';

  // 範囲外のページ（items が空で totalCount が 1 以上）は、最後のページに直して読み直す（履歴は置き換える。6章）
  useEffect(() => {
    if (list && refreshPhase === 'idle' && list.items.length === 0 && list.totalCount >= 1 && list.totalPages >= 1) {
      setSearchParams(toSearchParams({ ...conditions, page: list.totalPages }), { replace: true });
    }
    // 条件（conditions）は query から決まる。list は、今の query で読んだものだけが入る。
    // 修正・取り消しのあとの読み直しでは、list が新しくなった時点では refreshPhase がまだ loading なので、idle に戻ったときにも確かめる
  }, [list, refreshPhase]);

  /** 条件を URL に入れる。同じなら何もしない。履歴は積む（push）。直すときだけ置き換える */
  const go = (next: LoanHistoryConditions) => {
    const params = toSearchParams(next);
    if (params.toString() !== rawParams) {
      setSearchParams(params);
    }
  };

  /** 「検索」か Enter。入力欄の文字を条件にする。貸出日の始めが終わりより後ろなら、API は呼ばない（3章 No.4・10章 No.3） */
  const handleSearch = () => {
    if (lentFromInput !== '' && lentToInput !== '' && lentFromInput > lentToInput) {
      setLentRangeError(LENT_RANGE_MESSAGE);
      return;
    }
    setLentRangeError(null);
    go({
      managementNo: managementNoInput.trim(),
      borrower: borrowerInput.trim(),
      lentFrom: lentFromInput,
      lentTo: lentToInput,
      returnStatus: conditions.returnStatus,
      page: 1,
    });
  };

  /** 状態を選んだら、すぐ条件にする。ほかの条件は、いまの URL のまま。ページは1に戻す */
  const handleReturnStatusChange = (returnStatus: ReturnStatus) => go({ ...conditions, returnStatus, page: 1 });

  const handleClear = () => {
    setManagementNoInput('');
    setBorrowerInput('');
    setLentFromInput('');
    setLentToInput('');
    setLentRangeError(null);
    go(DEFAULT_CONDITIONS);
  };

  /** 操作の失敗を、赤の帯に出す。401 は common/api がログイン画面に移す。あとの動きを返す。401 は何もしないので null */
  const showFailure = (error: ApiError): 'keep' | 'close' | 'refresh' | null => {
    if (error.status === 401) {
      return null;
    }
    message.error(error.message);
    return followUpOf(error);
  };

  const handleEditFailed = (error: ApiError) => {
    const follow = showFailure(error);
    if (follow !== null && follow !== 'keep') {
      setEdit(null);
      if (follow === 'refresh') {
        refresh();
      }
    }
  };
  const handleEditSaved = (managementNo: string) => {
    setEdit(null);
    message.success(`修正しました（${managementNo}）`);
    refresh();
  };

  /** 取り消しの確認で「取り消す」を押したとき */
  const handleCancelConfirm = async () => {
    const target = cancelTarget;
    if (target === null) {
      return;
    }
    message.clear();
    setBusy(true);
    try {
      await deleteLoanHistory(target.id);
      setCancelTarget(null);
      message.success(`取り消しました（${target.managementNo}）`);
      refresh();
    } catch (e) {
      const follow = showFailure(e instanceof ApiError ? e : new ApiError(0, String(e), null));
      if (follow !== null && follow !== 'keep') {
        setCancelTarget(null);
        if (follow === 'refresh') {
          refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  /** 取り消しの確認を閉じる（キャンセル・窓の外）。返事を待っている間は閉じない */
  const handleCancelClose = () => {
    if (!busy) {
      setCancelTarget(null);
    }
  };

  // 画面を開いて読み込むのに失敗したら（条件を変えたあとの読み込みも）、S-19 を出す（6章）
  if (error) {
    return <ApiErrorPage error={error} />;
  }

  const showList = list !== null && !loading && refreshPhase === 'idle';

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography variant="h5" component="h1">
        貸出履歴
      </Typography>

      <LoanHistorySearchForm
        returnStatus={conditions.returnStatus}
        managementNoInput={managementNoInput}
        borrowerInput={borrowerInput}
        lentFromInput={lentFromInput}
        lentToInput={lentToInput}
        lentRangeError={lentRangeError}
        onManagementNoInputChange={setManagementNoInput}
        onBorrowerInputChange={setBorrowerInput}
        onLentFromInputChange={(value) => {
          setLentFromInput(value);
          setLentRangeError(null);
        }}
        onLentToInputChange={(value) => {
          setLentToInput(value);
          setLentRangeError(null);
        }}
        onSearch={handleSearch}
        onReturnStatusChange={handleReturnStatusChange}
        onClear={handleClear}
        disabled={locked}
      />

      {showList ? (
        <>
          <Typography data-testid="loan-history-count">{list.totalCount}件</Typography>
          <LoanHistoryTable
            items={list.items}
            canManage={canManage}
            locked={locked}
            onEdit={(item) => {
              message.clear();
              setEditKey(editKey + 1);
              setEdit({ item, key: editKey + 1 });
            }}
            onCancel={(item) => {
              message.clear();
              setCancelTarget(item);
            }}
          />
          {list.totalPages >= 2 && (
            <Pagination
              count={list.totalPages}
              page={list.page}
              disabled={locked}
              onChange={(_event, page) => {
                go({ ...conditions, page });
                window.scrollTo({ top: 0 });
              }}
              sx={{ alignSelf: 'center' }}
            />
          )}
        </>
      ) : (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress data-testid="loan-history-loading" />
        </Box>
      )}

      {/* 開いているときだけ出す（開くたびに作り直す。入力欄を最初の値に戻すため） */}
      {edit !== null && (
        <LoanEditDialog
          key={edit.key}
          item={edit.item}
          onClose={() => setEdit(null)}
          onSaved={handleEditSaved}
          onFailed={handleEditFailed}
        />
      )}
      <ConfirmDialog
        open={cancelTarget !== null}
        title={CANCEL_CONFIRM_MESSAGE}
        message=""
        confirmLabel="取り消す"
        onConfirm={handleCancelConfirm}
        onCancel={handleCancelClose}
      />
    </Stack>
  );
}
