// 権限の一覧の表（画面設計 19章、詳細設計 role/S-16_権限一覧.md 3章）
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { RoleResponse } from '../types';

type RoleTableProps = {
  /** サーバーが返した順（権限は ID の順、権限項目は権限項目の並び順）のまま出す */
  roles: RoleResponse[];
  /** 「権限を管理する」を持つか。持たない人には「操作」の列ごと出さない（10章 No.2） */
  canManage: boolean;
  onEdit: (role: RoleResponse) => void;
};

export function RoleTable({ roles, canManage, onEdit }: RoleTableProps) {
  return (
    // PCだけの画面だが、狭い画面で開いても画面全体は横にスクロールさせず、表だけを横にスクロールする
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" data-testid="role-table">
        <TableHead>
          <TableRow>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>権限の名前</TableCell>
            <TableCell sx={{ minWidth: 240 }}>含んでいる権限項目</TableCell>
            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
              割り当てている人数
            </TableCell>
            {canManage && <TableCell>操作</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {roles.map((role) => (
            <TableRow key={role.id} data-testid="role-row">
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{role.name}</TableCell>
              {/* 省かずに全部出し、長いときは折り返す（10章 No.4） */}
              <TableCell>{role.permissions.map((permission) => permission.name).join('、')}</TableCell>
              <TableCell align="right">{role.userCount}</TableCell>
              {canManage && (
                <TableCell>
                  <Button variant="outlined" onClick={() => onEdit(role)} sx={{ whiteSpace: 'nowrap' }}>
                    編集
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
