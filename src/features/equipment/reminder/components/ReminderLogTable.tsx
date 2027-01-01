// S-12 催促履歴の表（詳細設計 equipment/reminder/S-12_催促履歴.md の2.2・3章 No.14〜18）。
// スマートフォンでも表のまま、表だけを横にスクロールする（2.3）
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { EMPTY, orDash } from '../../../../common/format/format';
import type { ReminderLogItemResponse } from '../types';
import { RESULT_LABEL, sentAtText } from './reminderDisplay';

type ReminderLogTableProps = {
  items: ReminderLogItemResponse[];
};

export function ReminderLogTable({ items }: ReminderLogTableProps) {
  return (
    <TableContainer sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid="reminder-log-table">
        <TableHead>
          <TableRow>
            <TableCell>送った日時</TableCell>
            <TableCell>宛先</TableCell>
            <TableCell>対象の備品</TableCell>
            <TableCell>結果</TableCell>
            <TableCell>失敗の理由</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id} data-testid="reminder-log-row">
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{sentAtText(item.sentAt)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.recipientName}</TableCell>
              {/* 備品の画面へのリンクにはしない（10章 No.7） */}
              <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 120 }}>
                {item.managementNos.length === 0 ? EMPTY : item.managementNos.join('、')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{RESULT_LABEL[item.result]}</TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 200 }}>{orDash(item.failureReason)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
