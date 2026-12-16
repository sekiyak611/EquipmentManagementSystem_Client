// S-08 備品詳細の貸出履歴（詳細設計 equipment/management/S-08_備品詳細.md の2.2・2.3・3章 No.24〜30）。
// PC は表、スマートフォンは1件ずつのカード。0件のときは、見出しだけを出す（文は足さない）
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatDate, orDash } from '../../../../common/format/format';
import type { LoanHistoryResponse } from '../types';

type LoanHistoryProps = {
  loans: LoanHistoryResponse[];
  /** スマートフォン（600px より狭い）か */
  isMobile: boolean;
  /** 「すべての履歴を見る」を出すか（LOAN_HISTORY_VIEW を持つか） */
  showViewAll: boolean;
  locked: boolean;
  onViewAll: () => void;
};

export function LoanHistory({ loans, isMobile, showViewAll, locked, onViewAll }: LoanHistoryProps) {
  return (
    <Stack spacing={1} component="section" data-testid="loan-history">
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="h6" component="h2">
          貸出履歴（新しい順）
        </Typography>
        {showViewAll && (
          <Button variant="outlined" disabled={locked} onClick={onViewAll} sx={{ minHeight: 44 }}>
            すべての履歴を見る
          </Button>
        )}
      </Stack>
      {loans.length > 0 &&
        (isMobile ? (
          <Stack spacing={1}>
            {loans.map((loan) => (
              <Card key={loan.id} variant="outlined" data-testid="loan-card">
                <CardContent>
                  <Stack spacing={0.5} sx={{ overflowWrap: 'anywhere' }}>
                    <Typography>
                      貸出日 {formatDate(loan.lentOn)}　借用者 {loan.borrowerName}
                    </Typography>
                    <Typography>
                      返却予定日 {formatDate(loan.dueOn)}　返却日 {formatDate(loan.returnedOn)}
                    </Typography>
                    <Typography sx={{ whiteSpace: 'pre-wrap' }}>メモ {orDash(loan.memo)}</Typography>
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Stack>
        ) : (
          <TableContainer>
            <Table size="small" data-testid="loan-table">
              <TableHead>
                <TableRow>
                  <TableCell>貸出日</TableCell>
                  <TableCell>借用者</TableCell>
                  <TableCell>返却予定日</TableCell>
                  <TableCell>返却日</TableCell>
                  <TableCell>メモ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loans.map((loan) => (
                  <TableRow key={loan.id} data-testid="loan-row">
                    <TableCell>{formatDate(loan.lentOn)}</TableCell>
                    <TableCell sx={{ overflowWrap: 'anywhere' }}>{loan.borrowerName}</TableCell>
                    <TableCell>{formatDate(loan.dueOn)}</TableCell>
                    <TableCell>{formatDate(loan.returnedOn)}</TableCell>
                    <TableCell sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{orDash(loan.memo)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ))}
    </Stack>
  );
}
