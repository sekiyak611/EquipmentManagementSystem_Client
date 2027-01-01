// S-12 催促履歴の探す条件（詳細設計 equipment/reminder/S-12_催促履歴.md の2.1・3章・5章）。
// 送った日（期間）・宛先の氏名は、「検索」か Enter で条件にする。結果は、選んだらすぐに条件にする（10章 No.2）
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { DATE_INPUT_MAX } from '../../../../common/format/format';
import {
  RECIPIENT_NAME_MAX_LENGTH,
  RESULT_CONDITION_LABEL,
  RESULT_CONDITIONS,
  type ResultCondition,
} from './reminderConditions';

type ReminderSearchFormProps = {
  /** いま条件になっている結果（URL の値） */
  result: ResultCondition;
  /** 入力の途中の値（検索を押す前の値） */
  sentFromInput: string;
  sentToInput: string;
  recipientNameInput: string;
  /** 送った日の期間の誤りの文（なければ null）。終わりの欄の下に出す */
  sentRangeError: string | null;
  onSentFromInputChange: (value: string) => void;
  onSentToInputChange: (value: string) => void;
  onRecipientNameInputChange: (value: string) => void;
  /** 「検索」か Enter */
  onSearch: () => void;
  /** 結果を選んだ */
  onResultChange: (value: ResultCondition) => void;
  onClear: () => void;
};

export function ReminderSearchForm({
  result,
  sentFromInput,
  sentToInput,
  recipientNameInput,
  sentRangeError,
  onSentFromInputChange,
  onSentToInputChange,
  onRecipientNameInputChange,
  onSearch,
  onResultChange,
  onClear,
}: ReminderSearchFormProps) {
  return (
    // 日付欄に min・max を付けるので、ブラウザ自前の吹き出しが先に出ないよう noValidate にする（S-12 の4章）
    <Box
      component="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSearch();
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: { sm: 'flex-start' } }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
          <TextField
            size="small"
            label="送った日"
            type="date"
            value={sentFromInput}
            onChange={(e) => onSentFromInputChange(e.target.value)}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { max: sentToInput !== '' ? sentToInput : DATE_INPUT_MAX },
            }}
            sx={{ flex: { xs: 1, sm: 'none' } }}
          />
          <Typography sx={{ pt: 1 }}>〜</Typography>
          <Box sx={{ flex: { xs: 1, sm: 'none' } }}>
            <TextField
              size="small"
              type="date"
              value={sentToInput}
              onChange={(e) => onSentToInputChange(e.target.value)}
              error={Boolean(sentRangeError)}
              slotProps={{
                // 見出しは付けない（左の「送った日」と「〜」でつなぐ）。読み上げ用の名前だけ付ける
                htmlInput: {
                  'aria-label': '送った日（終わり）',
                  min: sentFromInput !== '' ? sentFromInput : undefined,
                  max: DATE_INPUT_MAX,
                },
              }}
              fullWidth
            />
            {sentRangeError && <FormHelperText error>{sentRangeError}</FormHelperText>}
          </Box>
        </Stack>
        <TextField
          select
          size="small"
          label="結果"
          value={result}
          onChange={(e) => {
            const picked = RESULT_CONDITIONS.find((v) => v === e.target.value);
            if (picked) {
              onResultChange(picked);
            }
          }}
          sx={{ minWidth: { xs: '100%', sm: 140 } }}
        >
          {RESULT_CONDITIONS.map((value) => (
            <MenuItem key={value} value={value}>
              {RESULT_CONDITION_LABEL[value]}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="宛先の氏名"
          value={recipientNameInput}
          onChange={(e) => onRecipientNameInputChange(e.target.value)}
          slotProps={{ htmlInput: { maxLength: RECIPIENT_NAME_MAX_LENGTH } }}
          sx={{ minWidth: { xs: '100%', sm: 200 } }}
        />
        <Stack direction="row" spacing={1}>
          <Button type="submit" variant="contained" sx={{ minHeight: 44, flexShrink: 0 }}>
            検索
          </Button>
          <Button variant="text" onClick={onClear} sx={{ minHeight: 44, flexShrink: 0 }}>
            条件をクリア
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
