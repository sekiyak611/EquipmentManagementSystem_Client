// S-08 備品詳細の「基本情報」「仕様」「購入情報」「状態」「備考」（詳細設計 equipment/management/S-08_備品詳細.md の2.2・3章）。
// 名前と値は、スマートフォンでは1項目ずつ縦に、PC では横にいくつか並べる（2.3）。ボタンは、出してよいと呼ぶ側が決めたものだけ出す
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { EMPTY, formatDate, orDash } from '../../../../common/format/format';
import type { EquipmentDetailResponse } from '../types';
import { currentLoanOf, loanLabelOf, statusLabelOf, triStateLabel } from './equipmentDetailDisplay';
import { unconfirmedBackground } from './equipmentDisplay';

type EquipmentInfoProps = {
  equipment: EquipmentDetailResponse;
  /** 「確認した」「貸出を登録」「返却を登録」を出すか（権限項目と状態から、呼ぶ側が決める。3章 No.20〜22） */
  showConfirm: boolean;
  showLend: boolean;
  showReturn: boolean;
  /** 操作のボタンを押せなくするか（処理中・読み直し中。5章） */
  locked: boolean;
  onConfirm: () => void;
  onLend: () => void;
  onReturn: () => void;
};

/** 名前と値の1組 */
function Field({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <Box data-testid={testId} sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Box sx={{ overflowWrap: 'anywhere' }}>{children}</Box>
    </Box>
  );
}

/** 名前と値の並び。スマートフォンは1列、PC は入るだけ横に並べる */
function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(220px, 1fr))' },
      }}
    >
      {children}
    </Box>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack spacing={1} component="section">
      <Typography variant="h6" component="h2">
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

export function EquipmentInfo({
  equipment,
  showConfirm,
  showLend,
  showReturn,
  locked,
  onConfirm,
  onLend,
  onReturn,
}: EquipmentInfoProps) {
  const current = currentLoanOf(equipment);
  return (
    <Stack spacing={3}>
      <Section title="基本情報">
        <FieldGrid>
          <Field label="メーカー" testId="info-maker">{orDash(equipment.maker)}</Field>
          <Field label="モデル" testId="info-model">{orDash(equipment.model)}</Field>
          <Field label="シリアルNo" testId="info-serial-no">{orDash(equipment.serialNo)}</Field>
        </FieldGrid>
      </Section>
      <Section title="仕様">
        <FieldGrid>
          <Field label="サイズ" testId="info-size">{orDash(equipment.size)}</Field>
          <Field label="解像度" testId="info-resolution">{orDash(equipment.resolution)}</Field>
          <Field label="昇降" testId="info-height-adjustable">{triStateLabel(equipment.heightAdjustable)}</Field>
          <Field label="ピボット" testId="info-pivot">{triStateLabel(equipment.pivot)}</Field>
        </FieldGrid>
      </Section>
      <Section title="購入情報">
        <FieldGrid>
          <Field label="購入日" testId="info-purchased-on">{formatDate(equipment.purchasedOn)}</Field>
          <Field label="保証期日" testId="info-warranty-until">
            {formatDate(equipment.warrantyUntil)}
            {equipment.warrantyExpired && (
              <Chip label="保証切れ" color="error" size="small" sx={{ ml: 1 }} data-testid="warranty-expired" />
            )}
          </Field>
        </FieldGrid>
      </Section>
      <Section title="状態">
        <FieldGrid>
          <Field label="管理状態" testId="info-status">{statusLabelOf(equipment)}</Field>
          {equipment.status === 'DISPOSED' && (
            <Field label="廃棄日" testId="info-disposed-on">{formatDate(equipment.disposedOn)}</Field>
          )}
          <Field label="貸出状態" testId="info-loan-status">{loanLabelOf(equipment)}</Field>
          <Field label="貸出日" testId="info-lent-on">{current ? formatDate(current.lentOn) : EMPTY}</Field>
          <Field label="返却予定日" testId="info-due-on">{current ? formatDate(current.dueOn) : EMPTY}</Field>
          <Field label="最終確認日" testId="info-last-confirmed">
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
              <Box
                component="span"
                data-testid="last-confirmed"
                sx={{ px: 0.5, bgcolor: unconfirmedBackground(equipment) }}
              >
                {formatDate(equipment.lastConfirmedOn)}
              </Box>
              {showConfirm && (
                <Button variant="contained" size="small" disabled={locked} onClick={onConfirm} sx={{ minHeight: 44 }}>
                  確認した
                </Button>
              )}
            </Stack>
          </Field>
        </FieldGrid>
        {(showReturn || showLend) && (
          <Stack direction="row" spacing={1}>
            {showReturn && (
              <Button variant="contained" disabled={locked} onClick={onReturn} sx={{ minHeight: 44 }}>
                返却を登録
              </Button>
            )}
            {showLend && (
              <Button variant="contained" disabled={locked} onClick={onLend} sx={{ minHeight: 44 }}>
                貸出を登録
              </Button>
            )}
          </Stack>
        )}
      </Section>
      <Section title="備考">
        <Typography data-testid="info-note" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {orDash(equipment.note)}
        </Typography>
      </Section>
    </Stack>
  );
}
