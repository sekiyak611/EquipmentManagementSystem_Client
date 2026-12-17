// 「返却を登録」のダイアログ（詳細設計 equipment/management/S-08_備品詳細.md 3章・4章・5章 No.9・9.2）。
// 開くたびに作り直す（呼ぶ側が、開いているときだけ出す）ので、入力欄と誤りの文は、開いたときは最初の値。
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
import { returnEquipment } from '../api';
import type { EquipmentDetailResponse, EquipmentLoanResponse } from '../types';
import { currentLoanOf, dateForMessage, equipmentSummaryText, isIsoDate } from './equipmentDetailDisplay';

/** メモの文字数の上限（4章） */
const MEMO_MAX_LENGTH = 200;
/** 誤りの文（メッセージ一覧 3章 S-08。一字も変えない） */
const RETURNED_ON_MESSAGE = '返却日は今日以前の日付を入力してください'; // E00027
const MEMO_MESSAGE = 'メモは200文字以内で入力してください'; // E00014
const afterLentOnMessage = (lentOn: string) => `返却日は貸出日（${dateForMessage(lentOn)}）以降にしてください`; // E00028

type FieldErrors = { returnedOn: string | null; memo: string | null };
const NO_ERRORS: FieldErrors = { returnedOn: null, memo: null };

type ReturnRegisterDialogProps = {
  /** URL の id（文字のまま。API のパスに使う。応答の equipment.id は、数にすると丸まるので、パスには使わない） */
  equipmentId: string;
  equipment: EquipmentDetailResponse;
  onClose: () => void;
  /** 返却を登録できたとき。サーバーが返した貸出履歴を渡す */
  onRegistered: (loan: EquipmentLoanResponse) => void;
  /** 入力欄の下に出せない失敗（赤の帯に出すもの）のとき */
  onFailed: (error: ApiError) => void;
};

export function ReturnRegisterDialog({ equipmentId, equipment, onClose, onRegistered, onFailed }: ReturnRegisterDialogProps) {
  const message = useMessage();
  const [returnedOn, setReturnedOn] = useState(() => todayInJapanIso());
  const [memo, setMemo] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  // 処理中は、窓の外を押しても、キャンセルを押しても閉じない（5章 No.9）
  const [submitting, setSubmitting] = useState(false);
  const returnedOnRef = useRef<HTMLInputElement>(null);
  // 今の貸出の貸出日。見つからないとき（起きない）は、貸出日の確かめを省く（3章）
  const lentOn = currentLoanOf(equipment)?.lentOn ?? null;
  const borrowerName = equipment.borrowerName;

  const handleSubmit = async () => {
    // 押したら、前の帯を消す
    message.clear();
    const found: FieldErrors = { ...NO_ERRORS };
    const unreadable = returnedOnRef.current?.validity.badInput === true;
    if (unreadable || !isIsoDate(returnedOn) || returnedOn > todayInJapanIso()) {
      found.returnedOn = RETURNED_ON_MESSAGE;
    } else if (lentOn !== null && returnedOn < lentOn) {
      found.returnedOn = afterLentOnMessage(lentOn);
    }
    // 送る前に、前後の空白を取り除く（空なら null。サーバーも同じ）
    const trimmed = memo.trim();
    if (trimmed.length > MEMO_MAX_LENGTH) {
      found.memo = MEMO_MESSAGE;
    }
    if (found.returnedOn || found.memo) {
      setErrors(found);
      return;
    }
    setErrors(NO_ERRORS);
    setSubmitting(true);
    try {
      const loan = await returnEquipment(equipmentId, { returnedOn, memo: trimmed === '' ? null : trimmed });
      onRegistered(loan);
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      const fields = error.fieldMessages();
      if (error.status === 400 && (fields.returnedOn || fields.memo)) {
        // サーバーの入力の誤り：ダイアログを開いたまま、入力欄の下に出す
        setErrors({ returnedOn: fields.returnedOn ?? null, memo: fields.memo ?? null });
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
      aria-labelledby="return-register-dialog-title"
      fullWidth
      maxWidth="xs"
    >
      <form noValidate onSubmit={(e: FormEvent) => e.preventDefault()}>
        <DialogTitle id="return-register-dialog-title">返却を登録</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography sx={{ overflowWrap: 'anywhere' }}>
              返却する備品　{equipmentSummaryText(equipment)}
              {borrowerName && `　借用者　${borrowerName}`}
            </Typography>
            <TextField
              label="返却日"
              type="date"
              required
              value={returnedOn}
              onChange={(e) => {
                setReturnedOn(e.target.value);
                setErrors((prev) => ({ ...prev, returnedOn: null }));
              }}
              error={Boolean(errors.returnedOn)}
              helperText={errors.returnedOn}
              inputRef={returnedOnRef}
              fullWidth
              slotProps={{
                inputLabel: { shrink: true },
                // 貸出日より前・今日より後は、選べないようにする。文字で打ち込めるので、押したときにも確かめる（4章）
                htmlInput: { min: lentOn ?? undefined, max: todayInJapanIso() },
              }}
            />
            <TextField
              label="メモ"
              value={memo}
              onChange={(e) => {
                setMemo(e.target.value);
                setErrors((prev) => ({ ...prev, memo: null }));
              }}
              error={Boolean(errors.memo)}
              helperText={errors.memo}
              multiline
              minRows={2}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={submitting} sx={{ minHeight: 44 }}>
            キャンセル
          </Button>
          <SubmitButton type="submit" onClick={handleSubmit} sx={{ minHeight: 44 }}>
            返却を登録
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
