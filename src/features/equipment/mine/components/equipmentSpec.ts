// S-06 だけで使う、「仕様」の文字の作り方（詳細設計 equipment/mine/S-06_備品を借りる.md 3.2）
import type { AvailableEquipmentItemResponse } from '../types';

/** 値が入っていれば（null でも空白だけでもなければ）その文字を返す。なければ null */
function textOrNull(value: string | null): string | null {
  return value !== null && value.trim() !== '' ? value : null;
}

/** 昇降・ピボットの文字。true＝あり、false＝なし、null（未設定）は出さない（10章の No.3） */
function flagText(name: string, value: boolean | null): string | null {
  if (value === null) {
    return null;
  }
  return value ? `${name}あり` : `${name}なし`;
}

/**
 * 「仕様」の文字。サイズ・解像度・昇降・ピボットのうち、値が入っているものだけを「 / 」でつなぐ。
 * 1つもなければ空文字（呼ぶ側は、行を出さない）
 */
export function specText(item: AvailableEquipmentItemResponse): string {
  return [
    textOrNull(item.size),
    textOrNull(item.resolution),
    flagText('昇降', item.heightAdjustable),
    flagText('ピボット', item.pivot),
  ]
    .filter((v): v is string => v !== null)
    .join(' / ');
}
