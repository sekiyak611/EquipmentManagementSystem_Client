// S-20「結果」の中身（画面設計 21章、詳細設計 equipment/management/S-20_備品の一括登録.md 3章・9章）。
// エラーがなければ登録した件数、行のエラーがあれば、サーバーの文とエラーの一覧を出す
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ErrorItem } from '../../../../common/api/client';
import { CsvRowErrorTable } from '../../../../common/components/CsvRowErrorTable';

/** アップロードの結果。成功は件数、行のエラーはサーバーの文と行ごとの理由 */
export type EquipmentImportResultValue =
  | { kind: 'success'; createdCount: number }
  | { kind: 'rowErrors'; message: string; errors: ErrorItem[] };

export function EquipmentImportResult({ result }: { result: EquipmentImportResultValue }) {
  if (result.kind === 'success') {
    // 成功の文は、帯ではなくここに出して残す（画面設計 21.2）
    return <Typography data-testid="equipment-import-success">{`${result.createdCount}件の備品を登録しました`}</Typography>;
  }

  return (
    <Stack spacing={1}>
      <Typography color="error">{result.message}</Typography>
      {/* 返った順に、全部出す（10章 No.8） */}
      <CsvRowErrorTable errors={result.errors} withManagementNo testIdPrefix="equipment-import" />
    </Stack>
  );
}
