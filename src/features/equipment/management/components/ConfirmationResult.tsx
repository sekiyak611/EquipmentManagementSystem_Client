// S-11「3. 結果」の中身（画面設計 14章、詳細設計 equipment/management/S-11_最終確認日の一括更新.md 3章）。
// エラーがなければ件数の3つ、行のエラーがあれば、サーバーの文とエラーの一覧を出す
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ErrorItem } from '../../../../common/api/client';
import { CsvRowErrorTable } from '../../../../common/components/CsvRowErrorTable';
import type { ConfirmationUploadResponse } from '../types';

/** アップロードの結果。成功は件数、行のエラーはサーバーの文と行ごとの理由 */
export type ConfirmationResultValue =
  | { kind: 'success'; counts: ConfirmationUploadResponse }
  | { kind: 'rowErrors'; message: string; errors: ErrorItem[] };

export function ConfirmationResult({ result }: { result: ConfirmationResultValue }) {
  if (result.kind === 'success') {
    return (
      <Stack spacing={0.5} data-testid="confirmation-success">
        <Typography>{`${result.counts.updatedCount}件の最終確認日を更新しました。`}</Typography>
        <Typography>{`確認日が空：${result.counts.blankCount}件`}</Typography>
        <Typography>{`古い日付のため更新しなかった：${result.counts.olderCount}件`}</Typography>
      </Stack>
    );
  }

  return (
    <Stack spacing={1}>
      <Typography color="error">{result.message}</Typography>
      {/* 返った順に、全部出す（10章 No.8） */}
      <CsvRowErrorTable errors={result.errors} withManagementNo testIdPrefix="confirmation" />
    </Stack>
  );
}
