// S-11 最終確認日の一括更新（画面設計 14章、詳細設計 equipment/management/S-11_最終確認日の一括更新.md）。
// 総務が使うPCの画面（画面一覧 7章）。テンプレートをダウンロードし、確認日を入れたファイルをアップロードする
import { useState, type ChangeEvent } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { ApiError } from '../../../../common/api/client';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { ErrorPage } from '../../../../common/components/ErrorPage';
import { useMessage } from '../../../../common/components/MessageProvider';
import { SubmitButton } from '../../../../common/components/SubmitButton';
import { getConfirmationTemplate, updateConfirmationsByCsv } from '../api';
import { ConfirmationResult, type ConfirmationResultValue } from '../components/ConfirmationResult';

/** 権限項目（データ設計 5.3）。CONFIRM_CSV：最終確認日をCSVで一括更新する */
const CONFIRM_CSV = 'CONFIRM_CSV';

/** ファイルの大きさの上限（画面設計 14章の 1MB。サーバーの app.csv-max-size と同じ。ちょうどは通る） */
const MAX_FILE_BYTES = 1024 * 1024;

export function ConfirmationUpdatePage() {
  const { me } = useAuth();
  if (!hasPermission(me, CONFIRM_CSV)) {
    // 権限がない人には、エラー画面（S-19。権限がない）を出す。API は呼ばない（6章）
    return <ErrorPage kind="forbidden" />;
  }
  return <ConfirmationUpdate />;
}

/**
 * 送る前のファイルの確かめ（4章の1〜3）。上から順に確かめ、最初の1つの文を返す。誤りがなければ null。
 * 大きすぎるファイルは、サーバーの答えが届かないことがあるので、画面でも確かめる。中身はサーバーが確かめる
 */
function checkFile(file: File | null): string | null {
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

/** ブラウザに、受け取ったファイルを保存させる */
function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function ConfirmationUpdate() {
  const message = useMessage();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // ファイル欄の中身は state から書き換えられないので、key を変えて作り直して空にする
  const [inputKey, setInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ConfirmationResultValue | null>(null);

  /** 操作の失敗を、赤の帯に出す。401 は common/api がログイン画面に移すので、何もしない */
  const showFailure = (error: ApiError) => {
    if (error.status !== 401) {
      message.error(error.message);
    }
  };
  const toApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(0, String(e), null));

  const handleDownload = async () => {
    message.clear();
    try {
      const { blob, fileName } = await getConfirmationTemplate();
      saveFile(blob, fileName);
    } catch (e) {
      showFailure(toApiError(e));
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null);
    setFileError(null);
  };

  const handleUpload = async () => {
    message.clear();
    setFileError(null);
    const problem = checkFile(file);
    if (file === null || problem !== null) {
      // まだ送っていないので、選んだファイルも前の結果も残す
      setFileError(problem);
      return;
    }
    setResult(null);
    setUploading(true);
    try {
      setResult({ kind: 'success', counts: await updateConfirmationsByCsv(file) });
    } catch (e) {
      const error = toApiError(e);
      // 400 は、ファイルの誤り（欄の下）と、行のエラー（結果の欄）に分ける（9.2）
      const fileMessage = error.status === 400 ? error.fieldMessages().file : undefined;
      const rowErrors = error.status === 400 ? error.errors.filter((item) => typeof item.row === 'number') : [];
      if (fileMessage !== undefined) {
        setFileError(fileMessage);
      } else if (rowErrors.length > 0) {
        setResult({ kind: 'rowErrors', message: error.message, errors: rowErrors });
      } else {
        showFailure(error);
      }
    } finally {
      // 送ったあとは、成功でも失敗でも、選んだファイルを外す（10章 No.3）
      setFile(null);
      setInputKey((key) => key + 1);
      setUploading(false);
    }
  };

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography variant="h5" component="h1">
        最終確認日の一括更新
      </Typography>

      <Typography variant="h6" component="h2">
        1. テンプレートをダウンロード
      </Typography>
      <Stack sx={{ alignItems: 'flex-start' }}>
        <SubmitButton onClick={handleDownload}>テンプレートをダウンロード</SubmitButton>
      </Stack>

      <Typography variant="h6" component="h2">
        2. 確認日を入れたファイルをアップロード
      </Typography>
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <TextField
          key={inputKey}
          type="file"
          label="ファイル"
          onChange={handleFileChange}
          disabled={uploading}
          error={fileError !== null}
          helperText={fileError}
          slotProps={{ htmlInput: { accept: '.csv' }, inputLabel: { shrink: true } }}
        />
        <SubmitButton onClick={handleUpload} sx={{ mt: 1 }}>
          アップロード
        </SubmitButton>
      </Stack>

      <Typography variant="h6" component="h2">
        3. 結果
      </Typography>
      {result && <ConfirmationResult result={result} />}
    </Stack>
  );
}
