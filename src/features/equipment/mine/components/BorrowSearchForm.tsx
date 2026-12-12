// S-06 探す条件の入力欄（画面設計 4章「探す条件」、詳細設計 equipment/mine/S-06_備品を借りる.md 3.1）
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import type { CategoryOptionResponse } from '../types';

/** キーワード欄の薄い字（画面設計 4章の絵）。読み上げ用の名前（aria-label）にも同じ文を使う（S-07 と同じ） */
const KEYWORD_PLACEHOLDER = '管理番号・メーカー・モデルで探す';
/** 種別の「すべて」を表す選択肢の値 */
const ALL = 'ALL';

type BorrowSearchFormProps = {
  keywordInput: string;
  onKeywordInputChange: (value: string) => void;
  /** 日本語の変換の始まり・終わり（変換中は、入力した文字を条件にしないため） */
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  /** 選んでいる種別のID。null は「すべて」 */
  categoryId: number | null;
  /** 種別の選択肢。読み込み前は null */
  categories: CategoryOptionResponse[] | null;
  onCategoryChange: (categoryId: number | null) => void;
};

export function BorrowSearchForm({
  keywordInput,
  onKeywordInputChange,
  onCompositionStart,
  onCompositionEnd,
  categoryId,
  categories,
  onCategoryChange,
}: BorrowSearchFormProps) {
  return (
    <Stack spacing={2}>
      <TextField
        fullWidth
        size="small"
        value={keywordInput}
        onChange={(e) => onKeywordInputChange(e.target.value)}
        placeholder={KEYWORD_PLACEHOLDER}
        slotProps={{
          htmlInput: {
            'aria-label': KEYWORD_PLACEHOLDER,
            onCompositionStart,
            onCompositionEnd,
            // 変換の途中で別の所を押すと、compositionend が来ないブラウザがあるため、入力欄を離れたときも変換中をやめる
            onBlur: onCompositionEnd,
          },
        }}
      />
      <TextField
        select
        size="small"
        label="種別"
        fullWidth
        value={categoryId === null ? ALL : String(categoryId)}
        onChange={(e) => onCategoryChange(e.target.value === ALL ? null : Number(e.target.value))}
      >
        <MenuItem value={ALL}>すべて</MenuItem>
        {(categories ?? []).map((category) => (
          <MenuItem key={category.id} value={String(category.id)}>
            {category.name}
          </MenuItem>
        ))}
      </TextField>
    </Stack>
  );
}
