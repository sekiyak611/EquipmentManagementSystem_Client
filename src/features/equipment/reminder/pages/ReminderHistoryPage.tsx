// S-12 催促履歴（画面設計 15章、詳細設計 equipment/reminder/S-12_催促履歴.md）。総務が使うPCの画面（画面一覧 7章）。
// 探す条件は、画面のアドレス（URL の ? の後ろ）が持つ。S-10 貸出履歴と同じ作り
import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Pagination from '@mui/material/Pagination';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useSearchParams } from 'react-router';
import { useApi } from '../../../../common/api/useApi';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ApiErrorPage, ErrorPage } from '../../../../common/components/ErrorPage';
import { getLatestReminderRun, getReminderLogs } from '../api';
import {
  DEFAULT_CONDITIONS,
  parseSearchParams,
  toSearchParams,
  type ReminderLogConditions,
  type ResultCondition,
} from '../components/reminderConditions';
import { SENT_RANGE_MESSAGE } from '../components/reminderDisplay';
import { ReminderLatestSummary } from '../components/ReminderLatestSummary';
import { ReminderLogTable } from '../components/ReminderLogTable';
import { ReminderSearchForm } from '../components/ReminderSearchForm';

/** 権限項目（データ設計 5.3）。REMINDER_LOG_VIEW：催促履歴を見る */
const REMINDER_LOG_VIEW = 'REMINDER_LOG_VIEW';

export function ReminderHistoryPage() {
  const { me } = useAuth();
  if (!hasPermission(me, REMINDER_LOG_VIEW)) {
    // 権限がない人には、エラー画面（S-19。権限がない）を出す。E-03・E-04 は呼ばない（詳細設計 S-12 の6章）
    return <ErrorPage kind="forbidden" />;
  }
  return <ReminderHistory />;
}

function ReminderHistory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawParams = searchParams.toString();

  // 探す条件は URL から読む。決まった値でないものは、その条件だけ最初の値にする
  const conditions: ReminderLogConditions = useMemo(() => parseSearchParams(searchParams), [searchParams]);
  // 条件を、いつも同じ形にした URL の文字。一覧を読み直すかどうかの目印にもする
  const query = toSearchParams(conditions).toString();

  // URL の条件が決まった値でなかったときは、直した URL に置き換える（履歴は置き換える。5章）
  useEffect(() => {
    if (query !== rawParams) {
      setSearchParams(new URLSearchParams(query), { replace: true });
    }
  }, [query, rawParams, setSearchParams]);

  // 直近の結果（E-03）は、画面を開いたときに1回だけ読む（探す条件に関係しない）
  const latest = useApi(getLatestReminderRun, []);
  // 一覧（E-04）。どの条件で読んだかを一緒に持ち、今の条件のものだけを出す
  const logs = useApi(async () => ({ query, response: await getReminderLogs(conditions) }), [query]);
  const list = logs.data && logs.data.query === query ? logs.data.response : null;

  // 入力欄の途中の値。URL の値が変わったとき（戻る・進む・条件をクリア）は、欄をその値に合わせる。
  // 「検索」を押さずに結果を変えても、URL の値は変わらないので、書きかけの文字は残る（5章）
  const [sentFromInput, setSentFromInput] = useState(conditions.sentFrom);
  const [sentToInput, setSentToInput] = useState(conditions.sentTo);
  const [recipientNameInput, setRecipientNameInput] = useState(conditions.recipientName);
  const [sentRangeError, setSentRangeError] = useState<string | null>(null);
  useEffect(() => {
    setSentFromInput(conditions.sentFrom);
    setSentRangeError(null);
  }, [conditions.sentFrom]);
  useEffect(() => {
    setSentToInput(conditions.sentTo);
    setSentRangeError(null);
  }, [conditions.sentTo]);
  useEffect(() => setRecipientNameInput(conditions.recipientName), [conditions.recipientName]);

  // 範囲外のページ（items が空で totalCount が 1 以上）は、最後のページに直して読み直す（履歴は置き換える。6章）
  useEffect(() => {
    if (list && list.items.length === 0 && list.totalCount >= 1 && list.totalPages >= 1) {
      setSearchParams(toSearchParams({ ...conditions, page: list.totalPages }), { replace: true });
    }
    // 条件（conditions）は query から決まる。list は、今の query で読んだものだけが入る
  }, [list]);

  /** 条件を URL に入れる。同じなら何もしない。履歴は積む（push） */
  const go = (next: ReminderLogConditions) => {
    const params = toSearchParams(next);
    if (params.toString() !== rawParams) {
      setSearchParams(params);
    }
  };

  /** 「検索」か Enter。入力欄の値を条件にする。期間の始めが終わりより後ろなら、API は呼ばない（4章） */
  const handleSearch = () => {
    if (sentFromInput !== '' && sentToInput !== '' && sentFromInput > sentToInput) {
      setSentRangeError(SENT_RANGE_MESSAGE);
      return;
    }
    setSentRangeError(null);
    go({
      sentFrom: sentFromInput,
      sentTo: sentToInput,
      result: conditions.result,
      recipientName: recipientNameInput.trim(),
      page: 1,
    });
  };

  /** 結果を選んだら、すぐ条件にする。ほかの条件は、いまの URL のまま。ページは1に戻す */
  const handleResultChange = (result: ResultCondition) => go({ ...conditions, result, page: 1 });

  const handleClear = () => {
    setSentFromInput('');
    setSentToInput('');
    setRecipientNameInput('');
    setSentRangeError(null);
    go(DEFAULT_CONDITIONS);
  };

  // E-03・E-04 のどちらでも、読み込みに失敗したら S-19 を出す（6章）
  const error = latest.error ?? logs.error;
  if (error) {
    return <ApiErrorPage error={error} />;
  }

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography variant="h5" component="h1">
        催促履歴
      </Typography>

      {/* useApi は読み込み中も data が null なので、loading を先に見る（「まだ催促を送っていません」を先に出さない） */}
      {!latest.loading && <ReminderLatestSummary run={latest.data} />}

      <ReminderSearchForm
        result={conditions.result}
        sentFromInput={sentFromInput}
        sentToInput={sentToInput}
        recipientNameInput={recipientNameInput}
        sentRangeError={sentRangeError}
        onSentFromInputChange={(value) => {
          setSentFromInput(value);
          setSentRangeError(null);
        }}
        onSentToInputChange={(value) => {
          setSentToInput(value);
          setSentRangeError(null);
        }}
        onRecipientNameInputChange={setRecipientNameInput}
        onSearch={handleSearch}
        onResultChange={handleResultChange}
        onClear={handleClear}
      />

      {list !== null && !logs.loading ? (
        <>
          <Typography data-testid="reminder-log-count">{list.totalCount}件</Typography>
          <ReminderLogTable items={list.items} />
          {list.totalPages >= 2 && (
            <Pagination
              count={list.totalPages}
              page={list.page}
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
          <CircularProgress data-testid="reminder-log-loading" />
        </Box>
      )}
    </Stack>
  );
}
