// S-06 備品を借りる（画面設計 4章、詳細設計 equipment/mine/S-06_備品を借りる.md）。スマートフォン優先の画面（画面一覧 7章）
import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useNavigate } from 'react-router';
import { ApiError } from '../../../../common/api/client';
import { useApi } from '../../../../common/api/useApi';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ApiErrorPage, ErrorPage } from '../../../../common/components/ErrorPage';
import { useMessage } from '../../../../common/components/MessageProvider';
import { SubmitButton } from '../../../../common/components/SubmitButton';
import { getAvailableEquipment, getCategoryOptions } from '../api';
import { AvailableEquipmentCard } from '../components/AvailableEquipmentCard';
import { BorrowDialog } from '../components/BorrowDialog';
import { BorrowSearchForm } from '../components/BorrowSearchForm';
import type { AvailableEquipmentItemResponse, AvailableEquipmentListResponse, MyLoanItemResponse } from '../types';

/** この画面を開ける権限項目（データ設計 5.3「備品を借りる・返す（自分）」） */
const LOAN_SELF = 'LOAN_SELF';
/** キーワードを打つのが止まってから、条件にするまでの時間（10章 No.6） */
const KEYWORD_DEBOUNCE_MS = 400;

export function BorrowPage() {
  const { me } = useAuth();
  if (!hasPermission(me, LOAN_SELF)) {
    // 権限がない人には、エラー画面（S-19。権限がない）を出す。K-01・B-05 は呼ばない（詳細設計 S-06 の6章）
    return <ErrorPage kind="forbidden" />;
  }
  return <Borrow />;
}

/** 1ページ目の返事。どの条件で読んだ値かの印（key）を付ける（useApi は、条件が変わった直後の1回、前の値を持ったままになるため。3.1） */
type FirstPage = { key: string; page: AvailableEquipmentListResponse };

/** 「さらに表示」で足した分。どの条件・どの読み直しのものかの印（key）を付ける */
type ExtraPages = {
  key: string;
  items: AvailableEquipmentItemResponse[];
  lastPage: number;
  totalCount: number;
  totalPages: number;
};

/** 「借りる」のダイアログの状態。key は開くたびに変え、入力欄を作り直す。閉じる途中も備品を出しておくため、target は閉じても残す */
type BorrowState = { open: boolean; target: AvailableEquipmentItemResponse | null; key: number };

function Borrow() {
  const message = useMessage();
  const navigate = useNavigate();
  // 入力欄の文字（keywordInput）と、条件にした文字（keyword。前後の空白を取り除いたもの）
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  // 「一覧を最新にする」を頼んだ回数（読み直しの合図）
  const [reloadCount, setReloadCount] = useState(0);
  const [extra, setExtra] = useState<ExtraPages | null>(null);
  // 日本語の変換中か（変換中は、入力した文字を条件にしない）
  const [composing, setComposing] = useState(false);
  const [borrowState, setBorrowState] = useState<BorrowState>({ open: false, target: null, key: 0 });

  const conditionKey = JSON.stringify([keyword, categoryId, reloadCount]);
  // 「さらに表示」の番号。押すたびと、条件が変わるたびに1増やす。返事が戻ったとき、番号が変わっていたら、古い返事なので捨てる
  // （条件が X → Y → X と戻っても、古い返事を足さないため。5章）
  const loadMoreSeq = useRef(0);

  const { data: categories, error: categoriesError } = useApi(() => getCategoryOptions(), []);
  const {
    data: first,
    loading,
    error: firstError,
  } = useApi<FirstPage>(async () => ({ key: conditionKey, page: await getAvailableEquipment({ keyword, categoryId, page: 1 }) }), [
    keyword,
    categoryId,
    reloadCount,
  ]);

  // キーワードは、入力が止まって0.4秒たったら条件にする。変換中は待つ（5章 No.2）
  useEffect(() => {
    if (composing) {
      return;
    }
    const timer = window.setTimeout(() => setKeyword(keywordInput.trim()), KEYWORD_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [keywordInput, composing]);

  // 条件が変わったら、「さらに表示」で足した分は捨てる
  useEffect(() => {
    loadMoreSeq.current += 1;
    setExtra(null);
  }, [conditionKey]);

  /** 一覧を最新にする：「さらに表示」の分を捨てて、1ページ目を読み直す（読み直しの間は、一覧と件数を隠す。5章） */
  const refresh = () => {
    setExtra(null);
    setReloadCount((c) => c + 1);
  };

  const handleCategoryChange = (next: number | null) => {
    setCategoryId(next);
    // 書きかけのキーワード（変換中でないもの）も、待たずに同時に条件にする（10章 No.16）
    if (!composing) {
      setKeyword(keywordInput.trim());
    }
  };

  const loadMore = async () => {
    if (!first || first.key !== conditionKey) {
      return;
    }
    message.clear();
    const startedKey = conditionKey;
    loadMoreSeq.current += 1;
    const seq = loadMoreSeq.current;
    const nextPage = (extra?.key === startedKey ? extra.lastPage : first.page.page) + 1;
    try {
      const result = await getAvailableEquipment({ keyword, categoryId, page: nextPage });
      if (loadMoreSeq.current !== seq) {
        // 待っている間に、条件が変わった・読み直しになった：古い条件の備品は足さない（5章）
        return;
      }
      setExtra((prev) => {
        const items = prev?.key === startedKey ? prev.items : [];
        return {
          key: startedKey,
          items: [...items, ...result.items],
          lastPage: result.page,
          totalCount: result.totalCount,
          totalPages: result.totalPages,
        };
      });
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      if (error.status !== 401) {
        // 401 は common/api がログイン画面に移す。それ以外は、一覧を残したまま赤の帯に出す（9.2）
        message.error(error.message);
      }
    }
  };

  /** 赤の帯に出す失敗（9.2）。帯がダイアログの後ろに隠れないよう、ダイアログを閉じる */
  const handleBorrowFailed = (e: ApiError) => {
    setBorrowState((prev) => ({ ...prev, open: false }));
    if (e.status === 401) {
      return;
    }
    message.error(e.message);
    // 400（管理中でない・形の誤り）と 409（先に借りられた）は、一覧を最新にする。403・503・500 はそのまま
    if (e.status === 400 || e.status === 409) {
      refresh();
    }
  };

  const handleBorrowed = (loan: MyLoanItemResponse) => {
    setBorrowState((prev) => ({ ...prev, open: false }));
    message.success(`借りました（${loan.managementNo}）`);
    navigate('/my-equipment');
  };

  // 画面を開いて読み込むのに失敗したら、S-19 を出す（common.md 11.10）。条件を変えたあと・読み直しのあとも同じ
  const loadError = categoriesError ?? firstError;
  if (loadError) {
    return <ApiErrorPage error={loadError} />;
  }

  // 今の条件で読んだ1ページ目だけを出す。違うあいだは読み込み中として、一覧と件数を隠す
  const firstReady = !loading && first !== null && first.key === conditionKey ? first.page : null;
  const extraReady = extra !== null && extra.key === conditionKey ? extra : null;

  let content;
  if (!firstReady) {
    content = (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
        <CircularProgress data-testid="borrow-loading" />
      </Box>
    );
  } else {
    const totalCount = extraReady?.totalCount ?? firstReady.totalCount;
    const totalPages = extraReady?.totalPages ?? firstReady.totalPages;
    const lastPage = extraReady?.lastPage ?? firstReady.page;
    if (totalCount === 0) {
      const noCondition = keyword === '' && categoryId === null;
      content = (
        <Typography data-testid="borrow-empty">
          {noCondition ? '借りられる備品がありません。' : '条件に合う備品がありません。'}
        </Typography>
      );
    } else {
      // 同じ備品は1回だけ出す（「さらに表示」の間に、ページの境目がずれることがあるため。3.1）
      const seen = new Set<number>();
      const items = [...firstReady.items, ...(extraReady?.items ?? [])].filter((item) => {
        if (seen.has(item.equipmentId)) {
          return false;
        }
        seen.add(item.equipmentId);
        return true;
      });
      content = (
        <>
          <Typography data-testid="borrow-count">{totalCount}件</Typography>
          {items.map((item) => (
            <AvailableEquipmentCard
              key={item.equipmentId}
              item={item}
              onBorrow={(target) => {
                message.clear();
                setBorrowState((prev) => ({ open: true, target, key: prev.key + 1 }));
              }}
            />
          ))}
          {lastPage < totalPages && (
            <SubmitButton
              variant="outlined"
              onClick={loadMore}
              sx={{ minHeight: 44, width: { xs: '100%', sm: 'auto' }, alignSelf: { sm: 'flex-start' } }}
            >
              さらに表示
            </SubmitButton>
          )}
        </>
      );
    }
  }

  return (
    <Container maxWidth="sm" disableGutters>
      <Stack spacing={2} sx={{ mt: 2 }}>
        <Button
          variant="text"
          onClick={() => navigate('/my-equipment')}
          sx={{ minHeight: 44, alignSelf: 'flex-start' }}
        >
          &lt; 自分の備品に戻る
        </Button>
        <Typography variant="h5" component="h1">
          備品を借りる
        </Typography>
        <BorrowSearchForm
          keywordInput={keywordInput}
          onKeywordInputChange={setKeywordInput}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          categoryId={categoryId}
          categories={categories}
          onCategoryChange={handleCategoryChange}
        />
        {content}
      </Stack>
      <BorrowDialog
        key={borrowState.key}
        open={borrowState.open}
        target={borrowState.target}
        onClose={() => setBorrowState((prev) => ({ ...prev, open: false }))}
        onBorrowed={handleBorrowed}
        onFailed={handleBorrowFailed}
      />
    </Container>
  );
}
