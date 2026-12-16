// 借用者を選ぶ入力欄（詳細設計 S-08 の2.2・5章 No.6・10章 No.5）。
// 文字を打つと、打ち終わって300ミリ秒待ってから、G-07 で候補を探す。MUI の初期の英語の文（No options・Loading…・Open・Close・Clear）は、1つも出さない。
import { useCallback, useEffect, useRef, useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import CircularProgress from '@mui/material/CircularProgress';
import TextField from '@mui/material/TextField';
import { ApiError } from '../../../../common/api/client';
import { getUserOptions } from '../api';
import type { UserOptionResponse } from '../types';
import { userOptionLabel } from './equipmentDetailDisplay';

/** 打ち終わってから、候補を探すまでの待ち時間（ミリ秒。5章 No.6） */
const SEARCH_WAIT_MS = 300;
/** 欄に入れられる文字数（G-07 の keyword の上限。10章 No.5） */
const KEYWORD_MAX_LENGTH = 100;

type BorrowerSelectProps = {
  value: UserOptionResponse | null;
  onChange: (user: UserOptionResponse) => void;
  /** 欄の文字が変わったとき（打った・選んだ・欄から外れて元に戻った）。選んだ人と欄の文字がずれていないかを、呼ぶ側が確かめるため */
  onTextChange: (text: string) => void;
  error?: string | null;
  disabled?: boolean;
  /** 候補を探すのに失敗したとき（ダイアログは開いたまま、赤の帯に出す。9.2） */
  onLoadFailed: (error: ApiError) => void;
};

export function BorrowerSelect({ value, onChange, onTextChange, error, disabled, onLoadFailed }: BorrowerSelectProps) {
  const [inputValue, setInputValue] = useState(value ? userOptionLabel(value) : '');
  const [options, setOptions] = useState<UserOptionResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  // 最後に頼んだ返事だけを使う（古い返事は捨てる）
  const requestId = useRef(0);
  const timer = useRef<number | null>(null);
  const loadedOnce = useRef(false);
  // 文字を打ったか（打ち始めて欄が開いたときに、keyword なしの読み込みをしないため）
  const typed = useRef(false);

  const load = useCallback(
    async (keyword: string) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const list = await getUserOptions(keyword);
        if (id === requestId.current) {
          setOptions(list);
          loadedOnce.current = true;
        }
      } catch (e) {
        if (id === requestId.current) {
          setOptions([]);
          onLoadFailed(e instanceof ApiError ? e : new ApiError(0, String(e), null));
        }
      } finally {
        if (id === requestId.current) {
          setLoading(false);
        }
      }
    },
    [onLoadFailed],
  );

  // 画面を閉じるときは、待っている探し直しをやめる
  useEffect(
    () => () => {
      requestId.current += 1;
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    },
    [],
  );

  const handleInputChange = (_: unknown, text: string, reason: string) => {
    setInputValue(text);
    onTextChange(text);
    // 選んだことによる欄の文字の変化（reset）では、読み直さない（5章 No.6）
    if (reason !== 'input') {
      return;
    }
    typed.current = true;
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
    }
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void load(text.trim());
    }, SEARCH_WAIT_MS);
  };

  const handleOpen = () => {
    setOpen(true);
    // 欄を最初に開いたときは、keyword なしで読む（先頭から20件）。文字を打ち始めて開いたときは、打った文字で読む（下の handleInputChange）
    // MUI は、打ち始めにも onOpen を呼ぶ。同じ操作の中で文字の変化も届くので、一息おいてから、打ったかを見る
    if (!loadedOnce.current) {
      window.setTimeout(() => {
        if (!typed.current && !loadedOnce.current) {
          void load('');
        }
      }, 0);
    }
  };

  // 選んだ人が、次の探し直しで候補から外れても、選んだ人は選択肢に残す（MUI の「選択肢にない値」の警告を出さない）
  const shown = value && !options.some((o) => o.id === value.id) ? [value, ...options] : options;

  return (
    <Autocomplete<UserOptionResponse, false, true, false>
      // 選び直したいときは、欄の文字を消して打ち直す（消すボタン・開くボタンは出さない。10章 No.5）
      disableClearable
      forcePopupIcon={false}
      // 候補が1件以上のときだけ、候補の窓を開く（「No options」を出さない）
      open={open && options.length > 0}
      onOpen={handleOpen}
      onClose={() => setOpen(false)}
      options={shown}
      // サーバーで絞った結果を、画面でもう一度絞らない
      filterOptions={(all) => all}
      getOptionLabel={userOptionLabel}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      // disableClearable の型は null を受け取れないが、未選択のときは null を渡す（MUI は null の値を受け付ける）
      value={value as UserOptionResponse}
      onChange={(_, selected) => onChange(selected)}
      inputValue={inputValue}
      onInputChange={handleInputChange}
      disabled={disabled}
      fullWidth
      renderInput={(params) => (
        <TextField
          {...params}
          label="借用者"
          required
          error={Boolean(error)}
          helperText={error}
          slotProps={{
            ...params.slotProps,
            htmlInput: { ...params.slotProps?.htmlInput, maxLength: KEYWORD_MAX_LENGTH },
            input: {
              ...params.slotProps?.input,
              endAdornment: loading ? <CircularProgress size={16} aria-hidden /> : null,
            },
          }}
        />
      )}
    />
  );
}
