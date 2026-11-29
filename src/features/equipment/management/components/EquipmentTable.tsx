// S-07 備品一覧の表（PC。詳細設計 equipment/management/S-07_備品一覧.md の2.2・3章）
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import { formatDate, orDash } from '../../../../common/format/format';
import type { EquipmentSummaryResponse } from '../types';
import { borrowerOf, canShowConfirm, loanLabelOf, rowBackground, unconfirmedBackground } from './equipmentDisplay';
import { STATUS_LABEL, type SortKey } from './searchConditions';

type EquipmentTableProps = {
  items: EquipmentSummaryResponse[];
  sort: SortKey;
  desc: boolean;
  /** 「操作」の列を出すか（CONFIRM_ALL を持つか。10章 No.8） */
  canConfirm: boolean;
  /** 「確認した」を送っている間は、すべての行のボタンを押せなくする（5章 No.8） */
  busy: boolean;
  onSort: (key: SortKey) => void;
  onConfirm: (item: EquipmentSummaryResponse) => void;
  /** 行を押したとき（S-08 に移る） */
  onOpen: (item: EquipmentSummaryResponse) => void;
};

export function EquipmentTable({ items, sort, desc, canConfirm, busy, onSort, onConfirm, onOpen }: EquipmentTableProps) {
  const direction = desc ? 'desc' : 'asc';
  return (
    // 幅が足りないときは、表だけを横にスクロールできるようにする（画面全体は横にスクロールさせない）
    <TableContainer>
      <Table size="small" data-testid="equipment-table">
        <TableHead>
          <TableRow>
            <TableCell sortDirection={sort === 'managementNo' ? direction : false}>
              <TableSortLabel
                active={sort === 'managementNo'}
                direction={direction}
                onClick={() => onSort('managementNo')}
              >
                管理番号
              </TableSortLabel>
            </TableCell>
            <TableCell>種別</TableCell>
            <TableCell>メーカー</TableCell>
            <TableCell>モデル</TableCell>
            <TableCell>管理状態</TableCell>
            <TableCell>貸出状態</TableCell>
            <TableCell>借用者</TableCell>
            <TableCell sortDirection={sort === 'lastConfirmedOn' ? direction : false}>
              <TableSortLabel
                active={sort === 'lastConfirmedOn'}
                direction={direction}
                onClick={() => onSort('lastConfirmedOn')}
              >
                最終確認日
              </TableSortLabel>
            </TableCell>
            {canConfirm && <TableCell>操作</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow
              key={item.id}
              hover
              data-testid="equipment-row"
              data-status={item.status}
              onClick={() => onOpen(item)}
              sx={{ cursor: 'pointer', bgcolor: rowBackground(item.status) }}
            >
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{item.managementNo}</TableCell>
              <TableCell>{item.categoryName}</TableCell>
              <TableCell>{orDash(item.maker)}</TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{orDash(item.model)}</TableCell>
              <TableCell>{STATUS_LABEL[item.status]}</TableCell>
              <TableCell>{loanLabelOf(item)}</TableCell>
              <TableCell>{borrowerOf(item)}</TableCell>
              <TableCell data-testid="last-confirmed" sx={{ bgcolor: unconfirmedBackground(item) }}>
                {formatDate(item.lastConfirmedOn)}
              </TableCell>
              {canConfirm && (
                // 押せない状態のボタン（確認済み・処理中）は、押しても下のセルに届くので、セルで止める（行を押したときの移り先 S-08 に移らない）
                <TableCell onClick={(e) => e.stopPropagation()}>
                  {canShowConfirm(item) &&
                    (item.confirmedThisMonth ? (
                      <Button variant="outlined" size="small" disabled>
                        確認済み
                      </Button>
                    ) : (
                      <Button
                        variant="contained"
                        size="small"
                        disabled={busy}
                        onClick={() => onConfirm(item)}
                      >
                        確認した
                      </Button>
                    ))}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
