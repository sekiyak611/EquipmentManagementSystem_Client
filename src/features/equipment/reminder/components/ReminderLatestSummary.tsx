// S-12 催促履歴の、直近の催促の結果の行（詳細設計 equipment/reminder/S-12_催促履歴.md の3章 No.2〜4）
import Typography from '@mui/material/Typography';
import type { ReminderRunLatestResponse } from '../types';
import { latestRunText, NO_RUN_MESSAGE } from './reminderDisplay';

type ReminderLatestSummaryProps = {
  /** 読み込んだ結果。まだ1度も催促していなければ null（読み込み中は、この部品を出さない） */
  run: ReminderRunLatestResponse | null;
};

export function ReminderLatestSummary({ run }: ReminderLatestSummaryProps) {
  if (run === null) {
    return <Typography data-testid="reminder-latest">{NO_RUN_MESSAGE}</Typography>;
  }
  return (
    // 失敗があれば、行全体を赤字にする（画面設計 15章）
    <Typography data-testid="reminder-latest" sx={{ color: run.failureCount >= 1 ? 'error.main' : undefined }}>
      {latestRunText(run)}
    </Typography>
  );
}
