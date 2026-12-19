// 変えた画面のファイル1つについて、動かすテストを決める（select-tests.sh から呼ぶ）。
// 使い方：node .github/scripts/tests-for-file.mjs src/features/<a>/<b>/<ファイル>
// 出力：動かすテストのファイル（スペース区切り）。決められないときは、何も出さない（呼ぶ側が、フォルダ全部のテストにする）。
//
// 決め方：
//   1. そのファイルを、直接・間接に import している pages/ の画面を、すべて見つける（そのファイル自身が画面でもよい）。
//   2. 画面ごとに、tests/page-map.txt に書いたテストを集める。
//   3. 次のときは、決められない（空を出す）。→ 書き漏れ・読み取れない import があっても、フォルダ全部を動かすだけで、見逃しは増えない。
//      ・画面が1つも見つからない
//      ・page-map.txt にない画面がある、対応表のテストのファイルが1つでも無い、テストのファイルが1つも残らない
//      ・まとまりの中に、このスクリプトが読み取れない import がある（二重引用符の from、import('…')、副作用だけの import、
//        まとまりの中で解決できない相対 import、ほかのまとまり（src/features の別のフォルダ）への相対 import）
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const file = (process.argv[2] ?? '').replace(/\\/g, '/');
const match = /^(src\/features\/[^/]+\/[^/]+)\/.+/.exec(file);
if (!match || !existsSync(file)) {
  process.exit(0);
}
const featureDir = match[1];

/** フォルダの下の .ts・.tsx を、すべて集める */
function collect(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) {
      found.push(...collect(path));
    } else if (/\.tsx?$/.test(name)) {
      found.push(path);
    }
  }
  return found;
}

const files = new Set(collect(featureDir));

/** import の相対パスを、ファイルに直す（まとまりの外・common への import は、対象にしない） */
function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = normalize(join(dirname(from), spec)).replace(/\\/g, '/');
  for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (files.has(candidate)) return candidate;
  }
  return null;
}

// 「だれが import しているか」の表を作る。読み取れない import が1つでもあれば、決められない
const importedBy = new Map([...files].map((f) => [f, new Set()]));
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  if (/from\s+"|\bimport\s*\(|^\s*import\s+['"]/m.test(text)) {
    process.exit(0);
  }
  for (const m of text.matchAll(/from\s+'([^']+)'/g)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue;
    const target = resolveImport(f, spec);
    if (target) {
      importedBy.get(target).add(f);
      continue;
    }
    // 解決できない相対 import：common などへの import は、対象外でよい。まとまりの中・ほかのまとまりへのものは、決められない
    const base = normalize(join(dirname(f), spec)).replace(/\\/g, '/');
    if (base.startsWith('src/features/')) {
      process.exit(0);
    }
  }
}

// そのファイルから、import している側へたどる
const reached = new Set([file]);
const queue = [file];
while (queue.length > 0) {
  for (const parent of importedBy.get(queue.pop()) ?? []) {
    if (!reached.has(parent)) {
      reached.add(parent);
      queue.push(parent);
    }
  }
}
const pages = [...reached].filter((f) => f.startsWith(`${featureDir}/pages/`));
if (pages.length === 0) process.exit(0);

// 画面とテストの対応表
const pageMap = new Map();
if (existsSync('tests/page-map.txt')) {
  for (const line of readFileSync('tests/page-map.txt', 'utf8').split(/\r?\n/)) {
    const text = line.replace(/#.*/, '').trim();
    if (text === '') continue;
    const [page, ...tests] = text.split(/\s+/);
    // 同じ画面の行が2つあれば、足し合わせる
    pageMap.set(page, [...(pageMap.get(page) ?? []), ...tests]);
  }
}

const tests = new Set();
for (const page of pages) {
  const mapped = pageMap.get(page);
  if (!mapped) process.exit(0);
  // 表にあるテストのファイルが無い（消した・名前を変えた）ときは、表が古いので、決められない
  if (!mapped.every((t) => existsSync(t))) process.exit(0);
  mapped.forEach((t) => tests.add(t));
}
if (tests.size > 0) {
  console.log([...tests].join(' '));
}
