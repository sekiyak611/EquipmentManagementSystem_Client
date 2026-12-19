// 貸出履歴の「修正」のダイアログ（詳細設計 equipment/management/S-10_貸出履歴.md の2.1・3章・4章・5章 No.8〜11・9.2）。
// 開くたびに作り直す（呼ぶ側が、開いているときだけ出す）ので、入力欄と誤りの文は、開いたときは最初の値。S-08 の LoanRegisterDialog と同じ作り。
import { useCallback, useRef, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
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
import { updateLoanHistory } from '../api';
import type { LoanHistoryItemResponse, UserOptionResponse } from '../types';
import { BorrowerSelect } from './BorrowerSelect';
import { DATE_INPUT_MAX, isIsoDate, userOptionLabel } from './equipmentDetailDisplay';
import {
  NO_LOAN_EDIT_ERRORS,
  hasLoanEditError,
  validateLoanEdit,
  type LoanEditErrors,
} from './loanHistoryDisplay';

type LoanEditDialogProps = {
  /** 直す行（D-01 が返した値。最初の値と version に使う） */
  item: LoanHistoryItemResponse;
  /** キャンセルを押したとき（処理中でないときだけ） */
  onClose: () => void;
  /** 修正できたとき。D-02 が返した管理番号を渡す */
  onSaved: (managementNo: string) => void;
  /** 入力欄の下・ダイアログの中に出せない失敗（赤の帯に出すもの）のとき */
  onFailed: (error: ApiError) => void;
};

export function LoanEditDialog({ item, onClose, onSaved, onFailed }: LoanEditDialogProps) {
  const message = useMessage();
  // 最初の借用者は、その行の借用者。メールアドレスは持っていないので空にする（欄には氏名だけを出す。10章 No.10）
  const [borrower, setBorrower] = useState<UserOptionResponse>({ id: item.userId, name: item.borrowerName, email: '' });
  // 借用者の欄に見えている文字。選んだ人の表示と違うとき（選んだあとに打ち直した）は、選んでいないのと同じに扱う
  const [borrowerText, setBorrowerText] = useState(() => userOptionLabel({ name: item.borrowerName, email: '' }));
  const [lentOn, setLentOn] = useState(item.lentOn);
  const [dueOn, setDueOn] = useState(item.dueOn ?? '');
  const [returnedOn, setReturnedOn] = useState(item.returnedOn ?? '');
  const [memo, setMemo] = useState(item.memo ?? '');
  const [errors, setErrors] = useState<LoanEditErrors>(NO_LOAN_EDIT_ERRORS);
  // 期間が重なるときの文（D-02 の errors なしの 400。10章 No.11）
  const [overlapError, setOverlapError] = useState<string | null>(null);
  // 処理中は、窓の外を押しても、キャンセルを押しても閉じない
  const [submitting, setSubmitting] = useState(false);
  const lentOnRef = useRef<HTMLInputElement>(null);
  const dueOnRef = useRef<HTMLInputElement>(null);
  const returnedOnRef = useRef<HTMLInputElement>(null);
  const today = todayInJapanIso();

  // 借用者の候補を探すのに失敗したときは、ダイアログを開いたまま、赤の帯に出す（9.2。401 は common/api が移す）
  const handleCandidatesFailed = useCallback(
    (error: ApiError) => {
      if (error.status !== 401) {
        message.error(error.message);
      }
    },
    [message],
  );

  /** どれかの欄を人が直したら、その欄の誤りの文と、重なりの文は消す（9.2） */
  const edited = (field: keyof LoanEditErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: null } : prev));
    setOverlapError(null);
  };

  const handleSubmit = async () => {
    // 押したら、前の帯・ダイアログの中の重なりの文を消す
    message.clear();
    setOverlapError(null);
    const found = validateLoanEdit(
      { borrowerSelected: borrowerText === userOptionLabel(borrower), lentOn, dueOn, returnedOn, memo },
      {
        lentOn: lentOnRef.current?.validity.badInput === true,
        dueOn: dueOnRef.current?.validity.badInput === true,
        returnedOn: returnedOnRef.current?.validity.badInput === true,
      },
      today,
    );
    if (hasLoanEditError(found)) {
      setErrors(found);
      return;
    }
    setErrors(NO_LOAN_EDIT_ERRORS);
    const trimmedMemo = memo.trim();
    setSubmitting(true);
    try {
      const saved = await updateLoanHistory(item.id, {
        userId: borrower.id,
        lentOn,
        dueOn: dueOn === '' ? null : dueOn,
        returnedOn: returnedOn === '' ? null : returnedOn,
        memo: trimmedMemo === '' ? null : trimmedMemo,
        version: item.version,
      });
      onSaved(saved.managementNo);
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      const fields = error.fieldMessages();
      if (error.status === 400 && (fields.userId || fields.lentOn || fields.dueOn || fields.returnedOn || fields.memo)) {
        // サーバーの入力の誤り：ダイアログを開いたまま、入力欄の下に出す
        setErrors({
          borrower: fields.userId ?? null,
          lentOn: fields.lentOn ?? null,
          dueOn: fields.dueOn ?? null,
          returnedOn: fields.returnedOn ?? null,
          memo: fields.memo ?? null,
        });
      } else if (error.status === 400 && error.errors.length === 0) {
        // 期間が重なる（E00043。errors なし）：ダイアログの中に出す
        setOverlapError(error.message);
      } else {
        onFailed(error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      aria-labelledby="loan-edit-dialog-title"
      fullWidth
      maxWidth="sm"
    >
      {/* 日付欄に min・max を付けるので、ブラウザ自前の吹き出しが先に出ないよう noValidate にする */}
      <form noValidate onSubmit={(e: FormEvent) => e.preventDefault()}>
        <DialogTitle id="loan-edit-dialog-title">貸出履歴の修正</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {/* 備品は変えられない（別の備品だった場合は、取り消して登録し直す） */}
            <Typography sx={{ overflowWrap: 'anywhere' }}>管理番号　{item.managementNo}</Typography>
            <BorrowerSelect
              value={borrower}
              onChange={(user) => {
                setBorrower(user);
                edited('borrower');
              }}
              onTextChange={(text) => {
                setBorrowerText(text);
                edited('borrower');
              }}
              error={errors.borrower}
              disabled={submitting}
              onLoadFailed={handleCandidatesFailed}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="貸出日"
                type="date"
                required
                value={lentOn}
                onChange={(e) => {
                  setLentOn(e.target.value);
                  edited('lentOn');
                }}
                error={Boolean(errors.lentOn)}
                helperText={errors.lentOn}
                inputRef={lentOnRef}
                fullWidth
                slotProps={{
                  inputLabel: { shrink: true },
                  // 今日より後の日は、選べないようにする。文字で打ち込めるので、押したときにも確かめる（4章）
                  htmlInput: { max: today },
                }}
              />
              <TextField
                label="返却予定日"
                type="date"
                value={dueOn}
                onChange={(e) => {
                  setDueOn(e.target.value);
                  edited('dueOn');
                }}
                error={Boolean(errors.dueOn)}
                helperText={errors.dueOn}
                inputRef={dueOnRef}
                fullWidth
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { min: isIsoDate(lentOn) ? lentOn : undefined, max: DATE_INPUT_MAX },
                }}
              />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="返却日"
                type="date"
                value={returnedOn}
                onChange={(e) => {
                  setReturnedOn(e.target.value);
                  edited('returnedOn');
                }}
                error={Boolean(errors.returnedOn)}
                helperText={errors.returnedOn}
                inputRef={returnedOnRef}
                fullWidth
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { min: isIsoDate(lentOn) ? lentOn : undefined, max: today },
                }}
              />
              <TextField
                label="メモ"
                multiline
                minRows={2}
                value={memo}
                onChange={(e) => {
                  setMemo(e.target.value);
                  edited('memo');
                }}
                error={Boolean(errors.memo)}
                helperText={errors.memo}
                fullWidth
              />
            </Stack>
            {overlapError && <Alert severity="error">{overlapError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={submitting} sx={{ minHeight: 44 }}>
            キャンセル
          </Button>
          <SubmitButton type="submit" onClick={handleSubmit} sx={{ minHeight: 44 }}>
            保存する
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
