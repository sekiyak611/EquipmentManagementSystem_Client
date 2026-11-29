// S-07 備品一覧（画面設計 10章、詳細設計 equipment/management/S-07_備品一覧.md）。
// 社員全員が使う画面で、スマートフォン優先の画面（画面一覧 7章）。探す条件は、画面のアドレス（URL の ? の後ろ）が持つ
import { useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Pagination from '@mui/material/Pagination';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../../../common/api/client';
import { useApi } from '../../../../common/api/useApi';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ApiErrorPage } from '../../../../common/components/ErrorPage';
import { useMessage } from '../../../../common/components/MessageProvider';
import { confirmEquipment, getCategoryOptions, getEquipmentList } from '../api';
import { EquipmentCard } from '../components/EquipmentCard';
import { EquipmentSearchForm } from '../components/EquipmentSearchForm';
import { EquipmentTable } from '../components/EquipmentTable';
import {
  DEFAULT_CONDITIONS,
  PRESETS,
  parseSearchParams,
  toSearchParams,
  type SearchConditions,
  type SortKey,
} from '../components/searchConditions';
import type { EquipmentSummaryResponse } from '../types';

/** 「確認した」を出す権限項目（データ設計 5.3「最終確認日を更新する（すべて）」。10章 No.8） */
const CONFIRM_ALL = 'CONFIRM_ALL';
/** 「＋ 新規登録」を出す権限項目（データ設計 5.3「備品を登録する」） */
const EQUIPMENT_CREATE = 'EQUIPMENT_CREATE';

export function EquipmentListPage() {
  // ログインしていれば、権限項目は要らない（RequireLogin の中。10章 No.19）。権限項目は、ボタンの出し分けだけに使う
  const { me } = useAuth();
  return (
    <EquipmentList canConfirm={hasPermission(me, CONFIRM_ALL)} canCreate={hasPermission(me, EQUIPMENT_CREATE)} />
  );
}

function EquipmentList({ canConfirm, canCreate }: { canConfirm: boolean; canCreate: boolean }) {
  const message = useMessage();
  const navigate = useNavigate();
  const theme = useTheme();
  // 境目は 600px（MUI の sm）。600px より狭いのがスマートフォン
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [searchParams, setSearchParams] = useSearchParams();
  const rawParams = searchParams.toString();

  // 種別の選択肢（K-01。初回だけ）
  const { data: categories, error: categoriesError } = useApi(() => getCategoryOptions(), []);

  // 探す条件は URL から読む。決まった値でないものは、その条件だけ最初の値にする。
  // 種別の ID が選択肢にないときは、選択肢を読んだあとで「すべて」にする（6章）
  const parsed = useMemo(() => parseSearchParams(searchParams), [searchParams]);
  const conditions: SearchConditions = useMemo(() => {
    if (categories && parsed.categoryId !== null && !categories.some((c) => c.id === parsed.categoryId)) {
      return { ...parsed, categoryId: null };
    }
    return parsed;
  }, [parsed, categories]);
  // 条件を、いつも同じ形にした URL の文字。一覧を読み直すかどうかの目印にもする
  const query = toSearchParams(conditions).toString();
  // 種別の ID を指定されているときは、選択肢を読むまで C-01 を呼ばずに待つ（6章）
  const ready = conditions.categoryId === null || categories !== null;

  // URL の条件が決まった値でなかったときは、直した URL に置き換える（履歴は置き換える。5章）
  useEffect(() => {
    if (query !== rawParams) {
      setSearchParams(new URLSearchParams(query), { replace: true });
    }
  }, [query, rawParams, setSearchParams]);

  // 一覧（C-01）。どの条件で読んだかを一緒に持ち、今の条件のものだけを出す
  const { data, loading, error, reload } = useApi(
    async () => (ready ? { query, response: await getEquipmentList(conditions) } : null),
    [query, ready],
  );
  const list = data && data.query === query ? data.response : null;

  // 読み直しの段階。useApi は読み込み中も前の値を持ち、loading が true になるのも1回遅れるため、
  // 読み直しを頼んでから終わるまで、一覧を隠す（6章）
  const [refreshPhase, setRefreshPhase] = useState<'idle' | 'waiting' | 'loading'>('idle');
  useEffect(() => {
    if (refreshPhase === 'waiting' && loading) {
      setRefreshPhase('loading');
    } else if (refreshPhase === 'loading' && !loading) {
      setRefreshPhase('idle');
    }
  }, [refreshPhase, loading]);
  /** 一覧を最新にする：今の探す条件で、C-01 を読み直す */
  const refresh = () => {
    setRefreshPhase('waiting');
    reload();
  };

  // キーワード欄の入力の途中の文字。URL の keyword が変わったとき（戻る・進む・条件をクリア）は、欄をその値に合わせる。
  // 「検索」を押さずにほかの条件を変えても、URL の keyword は変わらないので、書きかけの文字は残る（5章）
  const [keywordInput, setKeywordInput] = useState(conditions.keyword);
  useEffect(() => {
    setKeywordInput(conditions.keyword);
  }, [conditions.keyword]);

  const [filterOpen, setFilterOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // 「確認した」の返事で差し替えた行（備品の id → 返った1件）。一覧を読み直したら空に戻す（10章 No.10）
  const [patched, setPatched] = useState<Record<number, EquipmentSummaryResponse>>({});
  useEffect(() => {
    setPatched({});
  }, [data]);
  // 「確認した」を押したときの条件と比べるため、今の条件を持つ
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  // 範囲外のページ（items が空で totalCount が 1 以上）は、最後のページに直して読み直す（履歴は置き換える。6章）
  useEffect(() => {
    if (list && refreshPhase === 'idle' && list.items.length === 0 && list.totalCount >= 1 && list.totalPages >= 1) {
      setSearchParams(toSearchParams({ ...conditions, page: list.totalPages }), { replace: true });
    }
    // 条件（conditions）は query から決まる。list は、今の query で読んだものだけが入るので、list が変わったときだけ確かめればよい
  }, [list]);

  /** 条件を URL に入れる。同じなら何もしない。履歴は積む（push）。直すときだけ置き換える */
  const go = (next: SearchConditions) => {
    const params = toSearchParams(next);
    if (params.toString() !== rawParams) {
      setSearchParams(params);
    }
  };
  /** 条件を変える。ページは1に戻す */
  const change = (changed: Partial<SearchConditions>) => go({ ...conditions, ...changed, page: 1 });

  const handleSort = (key: SortKey) =>
    change({ sort: key, desc: conditions.sort === key ? !conditions.desc : false });

  const handleClear = () => {
    setKeywordInput('');
    go(DEFAULT_CONDITIONS);
  };

  /** 「確認した」（C-06）。成功したら、返った1件でその行だけを差し替える（一覧は読み直さない。10章 No.10） */
  const confirm = async (item: EquipmentSummaryResponse) => {
    message.clear();
    setBusy(true);
    const startedQuery = queryRef.current;
    try {
      const updated = await confirmEquipment(item.id);
      // 条件が変わっていたら、読み直した一覧を使い、返事の行は差し替えない
      if (queryRef.current === startedQuery) {
        setPatched((prev) => ({ ...prev, [updated.id]: updated }));
      }
      message.success(`確認しました（${item.managementNo}）`);
    } catch (e) {
      const apiError = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      // 401 は common/api がログイン画面に移す
      if (apiError.status !== 401) {
        message.error(apiError.message);
        // 管理中でなくなった・備品がない：一覧を最新にする。403・500・つながらない：一覧はそのまま（9.2）
        if (apiError.status === 400 || apiError.status === 404) {
          refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const open = (item: EquipmentSummaryResponse) => navigate(`/equipment/${item.id}`);

  // 画面を開いて読み込むのに失敗したら（種別も、条件を変えたあとの読み込みも）、S-19 を出す（6章）
  const loadError = categoriesError ?? error;
  if (loadError) {
    return <ApiErrorPage error={loadError} />;
  }

  const showList = list !== null && !loading && refreshPhase === 'idle';
  const items = list ? list.items.map((item) => patched[item.id] ?? item) : [];

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography variant="h5" component="h1">
          備品一覧
        </Typography>
        {canCreate && (
          <Button variant="contained" onClick={() => navigate('/equipment/new')} sx={{ minHeight: 44 }}>
            ＋ 新規登録
          </Button>
        )}
      </Stack>

      <EquipmentSearchForm
        conditions={conditions}
        categories={categories}
        keywordInput={keywordInput}
        onKeywordInputChange={setKeywordInput}
        onSearch={() => change({ keyword: keywordInput.trim() })}
        onChange={change}
        onPresetInventory={() => change(PRESETS.inventory)}
        onPresetUnconfirmedInStock={() => change(PRESETS.unconfirmedInStock)}
        onClear={handleClear}
        isMobile={isMobile}
        filterOpen={filterOpen}
        onToggleFilter={() => setFilterOpen((prev) => !prev)}
      />

      {showList ? (
        <>
          <Typography data-testid="equipment-count">{list.totalCount}件</Typography>
          {isMobile ? (
            <Stack spacing={1}>
              {items.map((item) => (
                <EquipmentCard key={item.id} item={item} canConfirm={canConfirm} busy={busy} onConfirm={confirm} onOpen={open} />
              ))}
            </Stack>
          ) : (
            <EquipmentTable
              items={items}
              sort={conditions.sort}
              desc={conditions.desc}
              canConfirm={canConfirm}
              busy={busy}
              onSort={handleSort}
              onConfirm={confirm}
              onOpen={open}
            />
          )}
          {list.totalPages >= 2 && (
            <Pagination
              count={list.totalPages}
              page={list.page}
              size={isMobile ? 'large' : 'medium'}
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
          <CircularProgress data-testid="equipment-loading" />
        </Box>
      )}
    </Stack>
  );
}
