#!/usr/bin/env bash
# 変えた機能のテストだけを決める（ZPOP-462。CLAUDE.md 6章）。
# 使い方：bash .github/scripts/select-tests.sh [差分の範囲]
#   差分の範囲の初めの値は origin/release/main...HEAD（プルリクエストの、変えたファイル）。
# 出力（1行）：
#   ALL                    … 全件を動かす（機能の外のものを変えたとき、決められないとき）
#   tests/auth tests/equipment/mine ...  … 動かすテストのフォルダ（またはファイル）
#   NONE                   … 動かすテストはない（ドキュメントだけを変えたとき）
# 決め方（features と tests は、同じ形のフォルダに分けてある。.claude/rules/react.md 4.3）：
#   src/features/<a>/<b>/…  → そのファイルを（直接・間接に）使っている画面を、すべて見つけ、tests/page-map.txt に書いた、その画面のテストだけ
#                           （決め方は .github/scripts/tests-for-file.mjs）。決められないとき（画面が見つからない・対応表にない画面がある）は、
#                           tests/<a>/<b> のフォルダ全部（なければ tests/<a>）
#   tests/page-map.txt      … 動かすテストを足さない（対応表そのものの変更。使うのは、上の行）
#   tests/<a>/<b>/…spec.ts  → そのファイル
#   src/routes.tsx・メニュー（src/common/components/menuItems.ts。機能ごとに1行足すだけの共有ファイル。CLAUDE.md 9章）
#                           → tests/common と tests/auth も動かす（ログインの確認・エラー画面・メニューの仕組みのテスト）
#   ドキュメントだけ（*.md、.claude/） → 動かすテストを足さない
#   それ以外（src/common、src/dev、tests/support、package.json、設定、.github など） → ALL
set -euo pipefail

range="${1:-origin/release/main...HEAD}"
# 名前を変えたファイルは、もとの名前も出す（--no-renames）
files="$(git diff --no-renames --name-only "$range")"

if [ -z "$files" ]; then
  echo ALL
  exit 0
fi

targets=""
add() {
  case " $targets " in
    *" $1 "*) ;;
    *) targets="$targets $1" ;;
  esac
}

while IFS= read -r f; do
  case "$f" in
    *.md|.claude/*|.gitignore) ;;
    src/routes.tsx|src/common/components/menuItems.ts)
      # 機能ごとに1行足すだけの共有ファイルだが、ログインの確認・エラー画面・見つからない画面・メニューの仕組みも入っている。
      # 全件にはせず、その仕組みのテスト（tests/common・tests/auth）を足す
      add tests/common
      add tests/auth
      ;;
    tests/page-map.txt) ;;
    src/features/*/*/*)
      # まず、そのファイルを使っている画面のテストだけに絞る。決められなければ、そのまとまりのテスト全部
      picked="$(node .github/scripts/tests-for-file.mjs "$f" || true)"
      if [ -n "$picked" ]; then
        for t in $picked; do add "$t"; done
      else
        rest="${f#src/features/}"
        a="${rest%%/*}"; rest="${rest#*/}"; b="${rest%%/*}"
        if [ -d "tests/$a/$b" ]; then add "tests/$a/$b"
        elif [ -d "tests/$a" ]; then add "tests/$a"
        else echo ALL; exit 0
        fi
      fi
      ;;
    tests/support/*) echo ALL; exit 0 ;;
    tests/*.spec.ts|tests/*/*.spec.ts|tests/*/*/*.spec.ts)
      # 消したテストのファイルは、動かせない
      if [ -f "$f" ]; then add "$f"; fi
      ;;
    *) echo ALL; exit 0 ;;
  esac
done <<< "$files"

targets="${targets# }"
if [ -z "$targets" ]; then echo NONE; else echo "$targets"; fi
