// S-17 の権限項目のチェック。区分ごとにまとめて並べる（画面設計 20章、詳細設計 role/S-17_権限登録・編集.md の2.2）
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Typography from '@mui/material/Typography';
import type { PermissionResponse } from '../types';

const ERROR_ID = 'role-permissions-error';

type PermissionCheckboxGroupsProps = {
  /** 権限項目の一覧（H-06。並び順はサーバーのまま） */
  permissions: PermissionResponse[];
  /** チェックしている権限項目のコード */
  selected: string[];
  onChange: (codes: string[]) => void;
  /** 欄の下に出す誤りの文 */
  error?: string;
};

export function PermissionCheckboxGroups({ permissions, selected, onChange, error }: PermissionCheckboxGroupsProps) {
  const groups = [...new Set(permissions.map((p) => p.group))];

  const toggle = (code: string, checked: boolean) => {
    onChange(checked ? [...selected, code] : selected.filter((c) => c !== code));
  };

  return (
    <FormControl component="fieldset" required error={Boolean(error)} aria-describedby={error ? ERROR_ID : undefined}>
      <FormLabel component="legend">権限項目</FormLabel>
      {groups.map((group, index) => (
        <Box key={group} sx={{ mt: 1 }}>
          <Typography variant="subtitle2" component="div" id={`role-permission-group-${index}`}>
            {group}
          </Typography>
          <FormGroup row role="group" aria-labelledby={`role-permission-group-${index}`}>
            {permissions
              .filter((p) => p.group === group)
              .map((p) => (
                <FormControlLabel
                  key={p.code}
                  label={p.name}
                  control={
                    <Checkbox checked={selected.includes(p.code)} onChange={(e) => toggle(p.code, e.target.checked)} />
                  }
                />
              ))}
          </FormGroup>
        </Box>
      ))}
      {error && <FormHelperText id={ERROR_ID}>{error}</FormHelperText>}
    </FormControl>
  );
}
