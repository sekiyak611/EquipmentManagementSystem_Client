// S-10 貸出履歴の表（詳細設計 equipment/management/S-10_貸出履歴.md の2.2・3章 No.11〜22）。
// スマートフォンでも表のまま、表だけを横にスクロールする（10章 No.4）
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { Link as RouterLink } from 'react-router';
import { formatDate, orDash } from '../../../../common/format/format';
import type { LoanHistoryItemResponse } from '../types';
import { makerModelText, registeredByLabel } from './loanHistoryDisplay';

type LoanHistoryTableProps = {
  items: LoanHistoryItemResponse[];
  /** 「修正」「取り消し」の列を出すか（LOAN_MANAGE を持つか） */
  canManage: boolean;
  /** 操作中・読み直し中は、操作のボタンとリンクを押せなくする */
  locked: boolean;
  onEdit: (item: LoanHistoryItemResponse) => void;
  onCancel: (item: LoanHistoryItemResponse) => void;
};

export function LoanHistoryTable({ items, canManage, locked, onEdit, onCancel }: LoanHistoryTableProps) {
  return (
    <TableContainer sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid="loan-history-table">
        <TableHead>
          <TableRow>
            <TableCell>貸出日</TableCell>
            <TableCell>管理番号</TableCell>
            <TableCell>種別</TableCell>
            <TableCell>メーカー・モデル</TableCell>
            <TableCell>借用者</TableCell>
            <TableCell>返却予定日</TableCell>
            <TableCell>返却日</TableCell>
            <TableCell>メモ</TableCell>
            <TableCell>登録した人</TableCell>
            {canManage && <TableCell>操作</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id} data-testid="loan-history-row">
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(item.lentOn)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {/* 削除済みの備品は、S-08 を開くと「見つからない」になるので、文字だけにする（10章 No.6） */}
                {item.equipmentDeleted || locked ? (
                  item.managementNo
                ) : (
                  <Link component={RouterLink} to={`/equipment/${item.equipmentId}`}>
                    {item.managementNo}
                  </Link>
                )}
              </TableCell>
              <TableCell>{item.categoryName}</TableCell>
              <TableCell>{makerModelText(item)}</TableCell>
              <TableCell>{item.borrowerName}</TableCell>
              {/* 返却予定日を過ぎても返却されていない行は、返却予定日を赤字にする（画面設計 13章） */}
              <TableCell sx={{ whiteSpace: 'nowrap', color: item.overdue ? 'error.main' : undefined }}>
                {formatDate(item.dueOn)}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(item.returnedOn)}</TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 120 }}>{orDash(item.memo)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{registeredByLabel(item.registeredBy)}</TableCell>
              {canManage && (
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Button size="small" disabled={locked} onClick={() => onEdit(item)} sx={{ minHeight: 44 }}>
                    修正
                  </Button>
                  <Button size="small" color="error" disabled={locked} onClick={() => onCancel(item)} sx={{ minHeight: 44 }}>
                    取り消し
                  </Button>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
