// S-20 備品の一括登録（移行）（画面設計 21章、詳細設計 equipment/management/S-20_備品の一括登録.md）。
// 総務が使うPCの画面（画面一覧 7章）。備品のCSVをアップロードして、まとめて登録する
import { useState, type ChangeEvent } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { ApiError } from '../../../../common/api/client';
import { useAuth } from '../../../../common/auth/AuthProvider';
import { hasPermission } from '../../../../common/auth/permissions';
import { checkCsvFile } from '../../../../common/components/csvFile';
import { ErrorPage } from '../../../../common/components/ErrorPage';
import { useMessage } from '../../../../common/components/MessageProvider';
import { SubmitButton } from '../../../../common/components/SubmitButton';
import { createEquipmentByCsv } from '../api';
import { EquipmentImportResult, type EquipmentImportResultValue } from '../components/EquipmentImportResult';

/** 権限項目（データ設計 5.3）。EQUIPMENT_CREATE：備品を登録する */
const EQUIPMENT_CREATE = 'EQUIPMENT_CREATE';

export function EquipmentImportPage() {
  const { me } = useAuth();
  if (!hasPermission(me, EQUIPMENT_CREATE)) {
    // 権限がない人には、エラー画面（S-19。権限がない）を出す。API は呼ばない（6章）
    return <ErrorPage kind="forbidden" />;
  }
  return <EquipmentImport />;
}

function EquipmentImport() {
  const message = useMessage();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // ファイル欄の中身は state から書き換えられないので、key を変えて作り直して空にする
  const [inputKey, setInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<EquipmentImportResultValue | null>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null);
    setFileError(null);
  };

  const handleUpload = async () => {
    message.clear();
    setFileError(null);
    const problem = checkCsvFile(file);
    if (file === null || problem !== null) {
      // まだ送っていないので、選んだファイルも前の結果も残す
      setFileError(problem);
      return;
    }
    setResult(null);
    setUploading(true);
    try {
      const { createdCount } = await createEquipmentByCsv(file);
      setResult({ kind: 'success', createdCount });
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e), null);
      // 400 は、ファイルの誤り（欄の下）と、行のエラー（結果の欄）に分ける（9.2）
      const fileMessage = error.status === 400 ? error.fieldMessages().file : undefined;
      const rowErrors = error.status === 400 ? error.errors.filter((item) => typeof item.row === 'number') : [];
      if (fileMessage !== undefined) {
        setFileError(fileMessage);
      } else if (rowErrors.length > 0) {
        setResult({ kind: 'rowErrors', message: error.message, errors: rowErrors });
      } else if (error.status !== 401) {
        // そのほかは赤の帯。401 は common/api がログイン画面に移すので、何もしない
        message.error(error.message);
      }
    } finally {
      // 送ったあとは、成功でも失敗でも、選んだファイルを外す（10章 No.6）
      setFile(null);
      setInputKey((key) => key + 1);
      setUploading(false);
    }
  };

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography variant="h5" component="h1">
        備品の一括登録（移行）
      </Typography>

      {/* テンプレートのダウンロードはないので、ファイル欄の上に列の案内を出す（画面設計 21.2） */}
      <Stack>
        <Typography>取り込むファイル（CSV。1行目は列名）</Typography>
        <Typography>
          列：管理番号 *、メーカー、モデル、シリアルNo、サイズ、解像度、昇降、ピボット、購入日、保証期日、廃棄日、管理状態 *、最終確認日、備考
        </Typography>
      </Stack>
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
        結果
      </Typography>
      {result && <EquipmentImportResult result={result} />}
    </Stack>
  );
}
