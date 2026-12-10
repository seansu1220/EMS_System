/**
 * 把 PDF 工作區的轉檔程式（Word、Excel、文字檔、其他圖片 → PDF）打包給 SelfWeb 的 PDF 工具用。
 * 用法：npm run build:selfweb-convert（SelfWeb 要跟本專案放在同一層資料夾）。
 * 產出在 ../SelfWeb/free-tools/vendor/pdf-convert/：pdf-convert.js 是入口，各格式的函式庫拆成獨立檔，用到才下載。
 */
import { build } from 'esbuild';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const OUT_DIR = here('../../SelfWeb/free-tools/vendor/pdf-convert/');
const LICENSED_PACKAGES = ['docx-preview', 'html2canvas-pro', 'exceljs', 'xlsx', 'heic-to'];

if (!existsSync(here('../../SelfWeb/free-tools/'))) {
  throw new Error(`找不到 SelfWeb 的 free-tools 資料夾（build-selfweb-pdf-convert）：${here('../../SelfWeb/free-tools/')}`);
}

/** 打包時把 pdf-lib、jszip 換成借用 SelfWeb 全域變數的小檔。 */
const useSelfWebGlobals = {
  name: 'selfweb-globals',
  setup(builder) {
    builder.onResolve({ filter: /^pdf-lib$/ }, () => ({ path: here('./selfweb-pdf-convert/pdf-lib-shim.js') }));
    builder.onResolve({ filter: /^jszip$/ }, () => ({ path: here('./selfweb-pdf-convert/jszip-shim.js') }));
  },
};

function writeLicenses() {
  const parts = LICENSED_PACKAGES.map((name) => {
    const pkg = JSON.parse(readFileSync(here(`../node_modules/${name}/package.json`), 'utf8'));
    const text = readFileSync(here(`../node_modules/${name}/LICENSE`), 'utf8');
    return `${name} ${pkg.version} — ${pkg.license}\n\n${text.trim()}\n`;
  });
  const header =
    '本資料夾由 EMS_System 的 scripts/build-selfweb-pdf-convert.mjs 產生，請勿手改。\n' +
    '以下套件以獨立檔案原樣提供（未修改原始碼），heic-to（LGPL-3.0）可自行替換為其他版本。\n\n';
  writeFileSync(`${OUT_DIR}THIRD_PARTY_LICENSES.txt`, header + parts.join('\n' + '='.repeat(72) + '\n\n'));
}

try {
  rmSync(OUT_DIR, { recursive: true, force: true });
  await build({
    entryPoints: { 'pdf-convert': here('./selfweb-pdf-convert/entry.ts') },
    outdir: OUT_DIR,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    chunkNames: 'chunk-[hash]',
    define: { 'import.meta.env': JSON.stringify({ BASE_URL: '/' }) },
    plugins: [useSelfWebGlobals],
    logLevel: 'warning',
  });
  writeLicenses();
  console.log(`已產生 SelfWeb 轉檔模組：${OUT_DIR}`);
} catch (error) {
  throw new Error(`打包 SelfWeb 轉檔模組失敗（build-selfweb-pdf-convert）：${error.message}`);
}
