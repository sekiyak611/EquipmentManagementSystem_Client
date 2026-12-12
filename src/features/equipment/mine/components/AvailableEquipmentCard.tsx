// S-06 借りられる備品1件の表示（画面設計 4章、詳細設計 equipment/mine/S-06_備品を借りる.md 3.1）
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { AvailableEquipmentItemResponse } from '../types';
import { specText } from './equipmentSpec';

type AvailableEquipmentCardProps = {
  item: AvailableEquipmentItemResponse;
  onBorrow: (item: AvailableEquipmentItemResponse) => void;
};

export function AvailableEquipmentCard({ item, onBorrow }: AvailableEquipmentCardProps) {
  // メーカーとモデルが両方なければ、その部分は出さない（10章 No.10 の (d)）
  const makerModel = [item.maker, item.model].filter((v) => v).join(' ');
  const spec = specText(item);
  return (
    <Card variant="outlined" data-testid="borrow-card">
      <CardContent>
        <Stack spacing={1}>
          <Typography variant="subtitle1" sx={{ fontWeight: 'bold', overflowWrap: 'anywhere' }}>
            {item.managementNo}　{item.categoryName}
          </Typography>
          {/* 仕様は、メーカー・モデルと同じ行に、全角の空白を空けて続ける（画面設計の絵。長ければ折り返す） */}
          {(makerModel || spec) && (
            <Typography sx={{ overflowWrap: 'anywhere' }}>
              {makerModel}
              {makerModel && spec && '　'}
              {spec}
            </Typography>
          )}
          <Button
            variant="contained"
            onClick={() => onBorrow(item)}
            sx={{ minHeight: 44, width: { xs: '100%', sm: 'auto' }, alignSelf: { sm: 'flex-start' } }}
          >
            借りる
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
