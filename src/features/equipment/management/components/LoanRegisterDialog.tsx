// 「貸出を登録」のダイアログ（詳細設計 equipment/management/S-08_備品詳細.md 3章・4章・5章 No.7・9.2）。
// 開くたびに作り直す（呼ぶ側が、開いているときだけ出す）ので、入力欄と誤りの文は、開いたときは最初の値。
import { useCallback, useRef, useState, type FormEvent } from 'react';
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
import { createEquipmentLoan } from '../api';
import type { EquipmentDetailResponse, EquipmentLoanResponse, UserOptionResponse } from '../types';
import { BorrowerSelect } from './BorrowerSelect';
import {
  DATE_INPUT_MAX,
  dateForMessage,
  equipmentSummaryText,
  isIsoDate,
  previousReturnedOnOf,
  userOptionLabel,
} from './equipmentDetailDisplay';

/** 誤りの文（メッセージ一覧 3章 S-08。一字も変えない） */
const BORROWER_MESSAGE = '借用者を選んでください'; // E00023
const LENT_ON_MESSAGE = '貸出日は今日以前の日付を入力してください'; // E00024
const DUE_ON_MESSAGE = '返却予定日は貸出日以降の日付を入力してください'; // E00026
const afterPreviousReturnMessage = (previous: string) => `貸出日は、前回の返却日（${dateForMessage(previous)}）以降にしてください`; // E00025

type FieldErrors = { borrower: string | null; lentOn: string | null; dueOn: string | null };
const NO_ERRORS: FieldErrors = { borrower: null, lentOn: null, dueOn: null };

type LoanRegisterDialogProps = {
  /** URL の id（文字のまま。API のパスに使う。応答の equipment.id は、数にすると丸まるので、パスには使わない） */
  equipmentId: string;
  equipment: EquipmentDetailResponse;
  /** キャンセルを押したとき・窓の外を押したとき（処理中でないときだけ） */
  onClose: () => void;
  /** 貸出を登録できたとき。サーバーが返した貸出履歴を渡す */
  onRegistered: (loan: EquipmentLoanResponse) => void;
  /** 入力欄の下に出せない失敗（赤の帯に出すもの）のとき */
  onFailed: (error: ApiError) => void;
};

export function LoanRegisterDialog({ equipmentId, equipment, onClose, onRegistered, onFailed }: LoanRegisterDialogProps) {
  const message = useMessage();
  const [borrower, setBorrower] = useState<UserOptionResponse | null>(null);
  // 借用者の欄に見えている文字。選んだ人の表示と違うとき（選んだあとに打ち直した）は、選んでいないのと同じに扱う
  const [borrowerText, setBorrowerText] = useState('');
  const [lentOn, setLentOn] = useState(() => todayInJapanIso());
  const [dueOn, setDueOn] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  // 処理中は、窓の外を押しても、キャンセルを押しても閉じない（5章 No.7）
  const [submitting, setSubmitting] = useState(false);
  const lentOnRef = useRef<HTMLInputElement>(null);
  const dueOnRef = useRef<HTMLInputElement>(null);
  const previousReturnedOn = previousReturnedOnOf(equipment);

  // 借用者の候補を探すのに失敗したときは、ダイアログを開いたまま、赤の帯に出す（9.2。401 は common/api が移す）
  const handleCandidatesFailed = useCallback(
    (error: ApiError) => {
      if (error.status !== 401) {
        message.error(error.message);
      }
    },
    [message],
  );

  const validate = (): FieldErrors => {
    const found: FieldErrors = { ...NO_ERRORS };
    if (borrower === null || borrowerText !== userOptionLabel(borrower)) {
      found.borrower = BORROWER_MESSAGE;
    }
    const lentUnreadable = lentOnRef.current?.validity.badInput === true;
    const lentReadable = !lentUnreadable && isIsoDate(lentOn);
    if (!lentReadable || lentOn > todayInJapanIso()) {
      // 空・日付として読めない入力・形の誤り・今日より後
      found.lentOn = LENT_ON_MESSAGE;
    } else if (previousReturnedOn !== null && lentOn < previousReturnedOn) {
      found.lentOn = afterPreviousReturnMessage(previousReturnedOn);
    }
    if (dueOnRef.current?.validity.badInput === true || (dueOn !== '' && !isIsoDate(dueOn))) {
      found.dueOn = DUE_ON_MESSAGE;
    } else if (dueOn !== '' && lentReadable && dueOn < lentOn) {
      found.dueOn = DUE_ON_MESSAGE;
    }
    return found;
  };

  const handleSubmit = async () => {
    // 押したら、前の帯を消す
    message.clear();
    const found = validate();
    if (found.borrower || found.lentOn || found.dueOn) {
      setErrors(found);
      return;
    }
    setErrors(NO_ERRORS);
    if (borrower === null) {
      return;
    }
    setSubmitting(true);
    try {
      const loan = await createEquipmentLoan(equipmentId, {
        userId: borrower.id,
        lentOn,
        dueOn: dueOn === '' ? null : dueOn,
      });
      onRegistered(loan);
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      const fields = error.fieldMessages();
      if (error.status === 400 && (fields.userId || fields.lentOn || fields.dueOn)) {
        // サーバーの入力の誤り：ダイアログを開いたまま、入力欄の下に出す
        setErrors({ borrower: fields.userId ?? null, lentOn: fields.lentOn ?? null, dueOn: fields.dueOn ?? null });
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
      aria-labelledby="loan-register-dialog-title"
      fullWidth
      maxWidth="xs"
    >
      <form noValidate onSubmit={(e: FormEvent) => e.preventDefault()}>
        <DialogTitle id="loan-register-dialog-title">貸出を登録</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography sx={{ overflowWrap: 'anywhere' }}>貸出する備品　{equipmentSummaryText(equipment)}</Typography>
            <BorrowerSelect
              value={borrower}
              onChange={(user) => {
                setBorrower(user);
                setErrors((prev) => ({ ...prev, borrower: null }));
              }}
              onTextChange={(text) => {
                setBorrowerText(text);
                // 人がその欄を直したら、誤りの文は消す（4章）。選んだ人と同じ文字に戻ったときも消えてよい
                setErrors((prev) => (prev.borrower ? { ...prev, borrower: null } : prev));
              }}
              error={errors.borrower}
              disabled={submitting}
              onLoadFailed={handleCandidatesFailed}
            />
            <TextField
              label="貸出日"
              type="date"
              required
              value={lentOn}
              onChange={(e) => {
                setLentOn(e.target.value);
                setErrors((prev) => ({ ...prev, lentOn: null }));
              }}
              error={Boolean(errors.lentOn)}
              helperText={errors.lentOn}
              inputRef={lentOnRef}
              fullWidth
              slotProps={{
                inputLabel: { shrink: true },
                // 今日より後の日は、選べないようにする。文字で打ち込めるので、押したときにも確かめる（4章）
                htmlInput: { max: todayInJapanIso() },
              }}
            />
            <TextField
              label="返却予定日"
              type="date"
              value={dueOn}
              onChange={(e) => {
                setDueOn(e.target.value);
                setErrors((prev) => ({ ...prev, dueOn: null }));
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
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={submitting} sx={{ minHeight: 44 }}>
            キャンセル
          </Button>
          <SubmitButton type="submit" onClick={handleSubmit} sx={{ minHeight: 44 }}>
            貸出を登録
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
