// CSV の行のエラーの一覧の表（詳細設計 common.md 11.11）。表の上の全体の文は、使う画面が出す
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { ErrorItem } from '../api/client';
import { orDash } from '../format/format';

type Props = {
  /** 行のエラー。返った順に、全部出す */
  errors: ErrorItem[];
  /** 管理番号の列を出すか */
  withManagementNo: boolean;
  /** テストで使う印（data-testid）の頭。表は `<頭>-errors`、行は `<頭>-error-row` */
  testIdPrefix: string;
};

export function CsvRowErrorTable({ errors, withManagementNo, testIdPrefix }: Props) {
  return (
    // PCだけの画面で使うが、狭い画面で開いても画面全体は横にスクロールさせず、表だけを横にスクロールする
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" data-testid={`${testIdPrefix}-errors`}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>行番号</TableCell>
            {withManagementNo && <TableCell sx={{ whiteSpace: 'nowrap' }}>管理番号</TableCell>}
            <TableCell sx={{ minWidth: 240 }}>理由</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {/* 同じ行番号が並ぶことがあるので、key は行番号と順番 */}
          {errors.map((error, index) => (
            <TableRow key={`${error.row}-${index}`} data-testid={`${testIdPrefix}-error-row`}>
              <TableCell>{error.row}</TableCell>
              {withManagementNo && <TableCell>{orDash(error.managementNo)}</TableCell>}
              <TableCell>{error.message}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
