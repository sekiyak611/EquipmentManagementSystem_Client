// S-10 貸出履歴の探す条件（詳細設計 equipment/management/S-10_貸出履歴.md の2.1・3章・5章）。
// 管理番号・借用者・貸出日（期間）は、「検索」か Enter で条件にする。状態は、選んだらすぐに条件にする（10章 No.2）
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { DATE_INPUT_MAX } from '../../../../common/format/format';
import {
  KEYWORD_MAX_LENGTH,
  RETURN_STATUS_LABEL,
  RETURN_STATUSES,
  type ReturnStatus,
} from './loanHistoryConditions';

type LoanHistorySearchFormProps = {
  /** いま条件になっている状態（URL の値） */
  returnStatus: ReturnStatus;
  /** 入力の途中の文字（検索を押す前の値） */
  managementNoInput: string;
  borrowerInput: string;
  lentFromInput: string;
  lentToInput: string;
  /** 貸出日の期間の誤りの文（なければ null）。終わりの欄の下に出す */
  lentRangeError: string | null;
  onManagementNoInputChange: (value: string) => void;
  onBorrowerInputChange: (value: string) => void;
  onLentFromInputChange: (value: string) => void;
  onLentToInputChange: (value: string) => void;
  /** 「検索」か Enter */
  onSearch: () => void;
  /** 状態を選んだ */
  onReturnStatusChange: (value: ReturnStatus) => void;
  onClear: () => void;
  /** 読み直しの間などは、ボタンを押せなくする */
  disabled: boolean;
};

export function LoanHistorySearchForm({
  returnStatus,
  managementNoInput,
  borrowerInput,
  lentFromInput,
  lentToInput,
  lentRangeError,
  onManagementNoInputChange,
  onBorrowerInputChange,
  onLentFromInputChange,
  onLentToInputChange,
  onSearch,
  onReturnStatusChange,
  onClear,
  disabled,
}: LoanHistorySearchFormProps) {
  return (
    // 日付欄に min・max を付けるので、ブラウザ自前の吹き出しが先に出ないよう noValidate にする（S-10 の3章）
    <Box
      component="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) {
          onSearch();
        }
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: { sm: 'flex-start' } }}>
        <TextField
          size="small"
          label="管理番号"
          value={managementNoInput}
          onChange={(e) => onManagementNoInputChange(e.target.value)}
          slotProps={{ htmlInput: { maxLength: KEYWORD_MAX_LENGTH } }}
          sx={{ minWidth: { xs: '100%', sm: 160 } }}
        />
        <TextField
          size="small"
          label="借用者"
          value={borrowerInput}
          onChange={(e) => onBorrowerInputChange(e.target.value)}
          slotProps={{ htmlInput: { maxLength: KEYWORD_MAX_LENGTH } }}
          sx={{ minWidth: { xs: '100%', sm: 200 } }}
        />
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
          <TextField
            size="small"
            label="貸出日"
            type="date"
            value={lentFromInput}
            onChange={(e) => onLentFromInputChange(e.target.value)}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { max: lentToInput !== '' ? lentToInput : DATE_INPUT_MAX },
            }}
            sx={{ flex: { xs: 1, sm: 'none' } }}
          />
          <Typography sx={{ pt: 1 }}>〜</Typography>
          <Box sx={{ flex: { xs: 1, sm: 'none' } }}>
            <TextField
              size="small"
              type="date"
              value={lentToInput}
              onChange={(e) => onLentToInputChange(e.target.value)}
              error={Boolean(lentRangeError)}
              slotProps={{
                // 見出しは付けない（左の「貸出日」と「〜」でつなぐ）。読み上げ用の名前だけ付ける
                htmlInput: {
                  'aria-label': '貸出日（終わり）',
                  min: lentFromInput !== '' ? lentFromInput : undefined,
                  max: DATE_INPUT_MAX,
                },
              }}
              fullWidth
            />
            {lentRangeError && <FormHelperText error>{lentRangeError}</FormHelperText>}
          </Box>
        </Stack>
        <TextField
          select
          size="small"
          label="状態"
          value={returnStatus}
          disabled={disabled}
          onChange={(e) => {
            const picked = RETURN_STATUSES.find((v) => v === e.target.value);
            if (picked) {
              onReturnStatusChange(picked);
            }
          }}
          sx={{ minWidth: { xs: '100%', sm: 140 } }}
        >
          {RETURN_STATUSES.map((value) => (
            <MenuItem key={value} value={value}>
              {RETURN_STATUS_LABEL[value]}
            </MenuItem>
          ))}
        </TextField>
        <Stack direction="row" spacing={1}>
          <Button type="submit" variant="contained" disabled={disabled} sx={{ minHeight: 44, flexShrink: 0 }}>
            検索
          </Button>
          <Button variant="text" disabled={disabled} onClick={onClear} sx={{ minHeight: 44, flexShrink: 0 }}>
            条件をクリア
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
