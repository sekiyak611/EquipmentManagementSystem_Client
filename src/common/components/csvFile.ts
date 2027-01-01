// CSV を送る画面で、送る前にファイルを確かめる（詳細設計 common.md 11.11。画面設計 14章・21章）

/** ファイルの大きさの上限（1MB。サーバーの app.csv-max-size と同じ。ちょうどは通る） */
const MAX_FILE_BYTES = 1024 * 1024;

/**
 * 送る前のファイルの確かめ。上から順に確かめ、最初の1つの文を返す。誤りがなければ null。
 * 大きすぎるファイルは、サーバーの答えが届かないことがあるので、画面でも確かめる。中身はサーバーが確かめる
 */
export function checkCsvFile(file: File | null): string | null {
  if (file === null) {
    return 'ファイルを選んでください';
  }
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return 'CSVファイルを選んでください';
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'ファイルが大きすぎます（1MBまで）';
  }
  return null;
}
