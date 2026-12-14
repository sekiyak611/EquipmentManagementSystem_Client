// 「借りる」のダイアログ（画面設計 4章、詳細設計 equipment/mine/S-06_備品を借りる.md 3.3・4章・9.2）
// 開くたびに作り直す（呼ぶ側が key を変える）ので、返却予定日と誤りの文は、開いたときは空。
import { useRef, useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { ApiError } from '../../../../common/api/client';
import { useMessage } from '../../../../common/components/MessageProvider';
import { SubmitButton } from '../../../../common/components/SubmitButton';
import { todayInJapanIso } from '../../../../common/format/format';
import { createLoan } from '../api';
import type { AvailableEquipmentItemResponse, MyLoanItemResponse } from '../types';
import { todayInJapanText } from './reminderText';

/** 返却予定日の誤りの文（画面設計 4章。日付として読めないときも、同じ文を出す。10章 No.10 の (c)） */
const DUE_ON_MESSAGE = '返却予定日は今日以降の日付を入力してください';
/** 日付の入力欄が受け取れる、いちばん後ろの日（年は4桁。10章 No.10 の (k)） */
const DUE_ON_MAX = '9999-12-31';

type BorrowDialogProps = {
  open: boolean;
  /** 借りる備品 */
  target: AvailableEquipmentItemResponse | null;
  onClose: () => void;
  /** 借りられたとき。サーバーが返した貸出履歴を渡す */
  onBorrowed: (loan: MyLoanItemResponse) => void;
  /** 入力欄の下に出せない失敗（赤の帯に出すもの）のとき */
  onFailed: (error: ApiError) => void;
};

export function BorrowDialog({ open, target, onClose, onBorrowed, onFailed }: BorrowDialogProps) {
  const message = useMessage();
  const [dueOn, setDueOn] = useState('');
  const [dueOnError, setDueOnError] = useState<string | null>(null);
  // 処理中は、窓の外を押しても、キャンセルを押しても閉じない（10章 No.10 の (g)）
  const [submitting, setSubmitting] = useState(false);
  const dueOnRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async () => {
    if (!target) {
      return;
    }
    // 押したら、前の帯を消す（5章 No.6）
    message.clear();
    // 入力チェック（4章）。空なら任意なので、チェックしない
    const unreadable = dueOnRef.current?.validity.badInput === true;
    const invalidForm = dueOn !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn);
    const beforeToday = dueOn !== '' && !invalidForm && dueOn < todayInJapanIso();
    if (unreadable || invalidForm || beforeToday) {
      setDueOnError(DUE_ON_MESSAGE);
      return;
    }
    setDueOnError(null);
    setSubmitting(true);
    try {
      const loan = await createLoan({ equipmentId: target.equipmentId, dueOn: dueOn === '' ? null : dueOn });
      onBorrowed(loan);
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      const fieldMessage = error.fieldMessages().dueOn;
      if (error.status === 400 && fieldMessage) {
        // サーバーの入力の誤り：ダイアログを開いたまま、返却予定日の下に出す
        setDueOnError(fieldMessage);
      } else {
        onFailed(error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const makerModel = [target?.maker, target?.model].filter((v) => v).join(' ');

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      aria-labelledby="borrow-dialog-title"
      fullWidth
      maxWidth="xs"
    >
      <form noValidate onSubmit={(e: FormEvent) => e.preventDefault()}>
        <DialogTitle id="borrow-dialog-title">借りる</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography sx={{ overflowWrap: 'anywhere' }}>
              借りる備品　{target?.managementNo}　{target?.categoryName}
              {makerModel && `　${makerModel}`}
            </Typography>
            <Typography>貸出日　{todayInJapanText()}</Typography>
            <TextField
              label="返却予定日"
              type="date"
              value={dueOn}
              onChange={(e) => {
                setDueOn(e.target.value);
                setDueOnError(null);
              }}
              error={Boolean(dueOnError)}
              helperText={dueOnError}
              inputRef={dueOnRef}
              fullWidth
              slotProps={{
                inputLabel: { shrink: true },
                // 今日より前の日は、選べないようにする。文字で打ち込めるので、押したときにも確かめる（4章）
                htmlInput: { min: todayInJapanIso(), max: DUE_ON_MAX },
              }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={submitting} sx={{ minHeight: 44 }}>
            キャンセル
          </Button>
          <SubmitButton type="submit" onClick={handleSubmit} sx={{ minHeight: 44 }}>
            借りる
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
