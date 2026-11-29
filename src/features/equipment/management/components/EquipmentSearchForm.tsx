// S-07 備品一覧の探す条件（詳細設計 equipment/management/S-07_備品一覧.md の2.1・3章・5章）。
// キーワードは「検索」か Enter で条件にする。ほかの条件は、選んだらすぐに条件にする（10章 No.1）
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { CategoryOptionResponse } from '../types';
import {
  CONFIRM_FILTER_LABEL,
  CONFIRM_FILTERS,
  LOAN_FILTER_LABEL,
  LOAN_FILTERS,
  STATUS_LABEL,
  STATUS_ORDER,
  type SearchConditions,
} from './searchConditions';

const KEYWORD_PLACEHOLDER = '管理番号・メーカー・モデル・シリアルNo・借用者で探す';

type EquipmentSearchFormProps = {
  conditions: SearchConditions;
  categories: CategoryOptionResponse[] | null;
  /** キーワード欄の入力の途中の文字 */
  keywordInput: string;
  onKeywordInputChange: (value: string) => void;
  /** 「検索」か Enter */
  onSearch: () => void;
  /** 種別・管理状態・貸出状態・確認を選んだ（変わった条件だけ渡す。ページは呼ぶ側が1に戻す） */
  onChange: (changed: Partial<SearchConditions>) => void;
  onPresetInventory: () => void;
  onPresetUnconfirmedInStock: () => void;
  onClear: () => void;
  /** スマートフォン（600px より狭い）か。条件を折りたたむ */
  isMobile: boolean;
  filterOpen: boolean;
  onToggleFilter: () => void;
};

export function EquipmentSearchForm({
  conditions,
  categories,
  keywordInput,
  onKeywordInputChange,
  onSearch,
  onChange,
  onPresetInventory,
  onPresetUnconfirmedInStock,
  onClear,
  isMobile,
  filterOpen,
  onToggleFilter,
}: EquipmentSearchFormProps) {
  const selectSx = { minWidth: { xs: '100%', sm: 160 } };
  return (
    <Stack spacing={2}>
      {/* キーワード欄と「検索」は、いつも出す */}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch();
        }}
        sx={{ display: 'flex', gap: 1 }}
      >
        <TextField
          fullWidth
          size="small"
          value={keywordInput}
          onChange={(e) => onKeywordInputChange(e.target.value)}
          placeholder={KEYWORD_PLACEHOLDER}
          slotProps={{ htmlInput: { 'aria-label': KEYWORD_PLACEHOLDER } }}
        />
        <Button type="submit" variant="contained" sx={{ minHeight: 44, flexShrink: 0 }}>
          検索
        </Button>
      </Box>

      {isMobile && (
        <Button
          variant="outlined"
          onClick={onToggleFilter}
          aria-expanded={filterOpen}
          sx={{ minHeight: 44, alignSelf: 'flex-start' }}
        >
          絞り込み {filterOpen ? '▲' : '▼'}
        </Button>
      )}

      {/* PC では、いつも開いている。スマートフォンでは、「絞り込み」で開け閉めする（最初は閉じている） */}
      <Collapse in={!isMobile || filterOpen}>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <TextField
              select
              size="small"
              label="種別"
              sx={selectSx}
              value={conditions.categoryId === null ? 'ALL' : String(conditions.categoryId)}
              onChange={(e) =>
                onChange({ categoryId: e.target.value === 'ALL' ? null : Number(e.target.value) })
              }
            >
              <MenuItem value="ALL">すべて</MenuItem>
              {(categories ?? []).map((category) => (
                <MenuItem key={category.id} value={String(category.id)}>
                  {category.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="管理状態"
              sx={selectSx}
              value={conditions.status}
              onChange={(e) => {
                // 複数選択のときは、選んだ値の配列が来る（型は文字になっているので、配列にそろえる）
                const picked: string[] = ([] as string[]).concat(e.target.value);
                // 並びは、管理中・廃棄・不明の固定の順。1つは必ず選んだままにする（10章 No.6）
                const status = STATUS_ORDER.filter((s) => picked.includes(s));
                if (status.length > 0) {
                  onChange({ status });
                }
              }}
              slotProps={{
                select: {
                  multiple: true,
                  renderValue: (selected) =>
                    STATUS_ORDER.filter((s) => Array.isArray(selected) && selected.includes(s))
                      .map((s) => STATUS_LABEL[s])
                      .join('・'),
                },
              }}
            >
              {STATUS_ORDER.map((status) => (
                <MenuItem key={status} value={status}>
                  {STATUS_LABEL[status]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="貸出状態"
              sx={selectSx}
              value={conditions.loanStatus}
              onChange={(e) => {
                const loanStatus = LOAN_FILTERS.find((v) => v === e.target.value);
                if (loanStatus) {
                  onChange({ loanStatus });
                }
              }}
            >
              {LOAN_FILTERS.map((value) => (
                <MenuItem key={value} value={value}>
                  {LOAN_FILTER_LABEL[value]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="確認"
              sx={selectSx}
              value={conditions.confirm}
              onChange={(e) => {
                const confirm = CONFIRM_FILTERS.find((v) => v === e.target.value);
                if (confirm) {
                  onChange({ confirm });
                }
              }}
            >
              {CONFIRM_FILTERS.map((value) => (
                <MenuItem key={value} value={value}>
                  {CONFIRM_FILTER_LABEL[value]}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <Typography variant="body2">よく使う絞り込み：</Typography>
            <Button variant="outlined" onClick={onPresetInventory}>
              棚卸対象
            </Button>
            <Button variant="outlined" onClick={onPresetUnconfirmedInStock}>
              保管中で未確認
            </Button>
            <Button variant="text" onClick={onClear}>
              条件をクリア
            </Button>
          </Stack>
        </Stack>
      </Collapse>
    </Stack>
  );
}
