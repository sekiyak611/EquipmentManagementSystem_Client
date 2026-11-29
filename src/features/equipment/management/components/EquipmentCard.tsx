// S-07 備品一覧の1件（スマートフォン。詳細設計 equipment/management/S-07_備品一覧.md の2.1・2.3・3章）。
// 表（EquipmentTable）と同じ項目・同じ色分け。管理状態・貸出状態は、色ではなく表と同じ表示名の文字で出す
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { formatDate, orDash } from '../../../../common/format/format';
import type { EquipmentSummaryResponse } from '../types';
import { borrowerOf, canShowConfirm, loanLabelOf, rowBackground, unconfirmedBackground } from './equipmentDisplay';
import { STATUS_LABEL } from './searchConditions';

type EquipmentCardProps = {
  item: EquipmentSummaryResponse;
  /** 「確認した」「確認済み」を出すか（CONFIRM_ALL を持つか。10章 No.8） */
  canConfirm: boolean;
  busy: boolean;
  onConfirm: (item: EquipmentSummaryResponse) => void;
  /** カードを押したとき（S-08 に移る） */
  onOpen: (item: EquipmentSummaryResponse) => void;
};

export function EquipmentCard({ item, canConfirm, busy, onConfirm, onOpen }: EquipmentCardProps) {
  const makerModel = [item.maker, item.model].filter((v) => v).join(' ');
  return (
    <Card
      variant="outlined"
      data-testid="equipment-card"
      data-status={item.status}
      sx={{ bgcolor: rowBackground(item.status) }}
    >
      {/* カード全体を押せるようにし、「確認した」は、その外に置く（ボタンの中にボタンを入れないため。押しても S-08 に移らない） */}
      <CardActionArea onClick={() => onOpen(item)}>
        <CardContent>
          <Stack spacing={0.5}>
            <Typography variant="subtitle1" sx={{ fontWeight: 'bold', overflowWrap: 'anywhere' }}>
              {item.managementNo}　{item.categoryName}
            </Typography>
            <Typography sx={{ overflowWrap: 'anywhere' }}>{orDash(makerModel)}</Typography>
            <Typography>
              {STATUS_LABEL[item.status]} / {loanLabelOf(item)} / {borrowerOf(item)}
            </Typography>
            <Typography>
              最終確認日{' '}
              <Box
                component="span"
                data-testid="last-confirmed"
                sx={{ px: 0.5, bgcolor: unconfirmedBackground(item) }}
              >
                {formatDate(item.lastConfirmedOn)}
              </Box>
            </Typography>
          </Stack>
        </CardContent>
      </CardActionArea>
      {canConfirm && canShowConfirm(item) && (
        <Box sx={{ px: 2, pb: 2 }}>
          {item.confirmedThisMonth ? (
            <Button variant="outlined" disabled sx={{ minHeight: 44 }}>
              確認済み
            </Button>
          ) : (
            <Button variant="contained" disabled={busy} onClick={() => onConfirm(item)} sx={{ minHeight: 44 }}>
              確認した
            </Button>
          )}
        </Box>
      )}
    </Card>
  );
}
