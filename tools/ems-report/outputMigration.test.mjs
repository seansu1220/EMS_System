/**
 * 舊位置產出搬進各功能資料夾（`outputMigration.mjs`）的測試。
 *
 * 一律在暫存夾裡做：把 PATHS 全部指過去，跑完還原、刪掉，不動使用者真正的產出。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PATHS, UNLOCK } from './config.mjs';
import { assertMigrated, migrateLegacyOutputs, planLegacyMoves } from './outputMigration.mjs';

const PATH_KEYS = ['outDir', 'reportDir', 'internalDir', 'monthlyDir', 'trafficDir', 'openCasesDir', 'revisionReportDir'];

/** 建暫存的 out/ 與各功能資料夾；回傳舊的解鎖修改紀錄資料夾位置。 */
async function withTemporaryDirs(context) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ems-migration-'));
  const original = Object.fromEntries(PATH_KEYS.map((key) => [key, PATHS[key]]));
  Object.assign(PATHS, {
    outDir: path.join(root, 'out'),
    reportDir: path.join(root, 'out', 'report'),
    internalDir: path.join(root, 'out', 'internal'),
    monthlyDir: path.join(root, '捷徑', '月度報表'),
    trafficDir: path.join(root, '捷徑', '二級以上因交通事故救護案件'),
    openCasesDir: path.join(root, '捷徑', '未結案案件統整'),
    revisionReportDir: path.join(root, '捷徑', '確認同仁修改救護紀錄表'),
  });
  context.after(async () => {
    Object.assign(PATHS, original);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  });
  return path.join(PATHS.internalDir, UNLOCK.revision.monthlyReport.dirName);
}

async function writeFile(filePath, content = 'x') {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

const exists = (target) => fs.access(target).then(() => true).catch(() => false);

test('列出要搬的：只挑認得的產出，進度檔與別人的檔案不動', () => {
  const paths = {
    outDir: 'O', reportDir: 'O/report', internalDir: 'O/internal',
    monthlyDir: 'M', trafficDir: 'T', openCasesDir: 'C', revisionReportDir: 'R',
  };
  const moves = planLegacyMoves({
    outFolders: ['2026-11-月報表', 'internal', 'report', 'raw', '2026-11-月報表-備份'],
    reportFiles: ['月度報表怎麼跑.md', '2026-11-到院前預警比率.xlsx'],
    internalFiles: [
      '2026-11-二級以上因交通事故救護案件.xlsx',
      '2026-09-01至2026-09-30-未結案案件統整.xlsx',
      '2026-09-01至2026-09-30-未結案案件統整進度.json',
      '2026-11-心電圖查核進度.json',
      '二級以上因交通事故救護案件-手動備份.xlsx',
    ],
    revisionFolders: ['2026-11-01至2026-11-30'],
  }, paths, 'O/internal/解鎖修改紀錄');

  const summary = moves.map((move) => `${move.feature}:${path.basename(move.from)}`).sort();
  assert.deepEqual(summary, [
    'monthly:2026-11-月報表',
    'monthly:月度報表怎麼跑.md',
    'openCases:2026-09-01至2026-09-30-未結案案件統整.xlsx',
    'revisionReport:2026-11-01至2026-11-30',
    'traffic:2026-11-二級以上因交通事故救護案件.xlsx',
  ]);
  const bundle = moves.find((move) => move.from.endsWith('2026-11-月報表'));
  assert.equal(bundle?.to, path.join('M', '2026-11-月報表'));
});

test('整包搬過去：月報表資料夾、來文格式、未結案統整、解鎖修改紀錄', async (context) => {
  const legacyRevisionDir = await withTemporaryDirs(context);
  await writeFile(path.join(PATHS.outDir, '2026-11-月報表', '2026-11-心電圖-人工判定.xlsx'), '使用者填過的');
  await writeFile(path.join(PATHS.internalDir, '2026-11-二級以上因交通事故救護案件.xlsx'));
  await writeFile(path.join(PATHS.internalDir, '2026-09-01至2026-09-30-未結案案件統整.xlsx'));
  await writeFile(path.join(PATHS.internalDir, '2026-09-01至2026-09-30-未結案案件統整進度.json'));
  await writeFile(path.join(legacyRevisionDir, '2026-11-01至2026-11-30', '解鎖修改紀錄_2026-11-01至2026-11-30.xlsx'));

  const result = await migrateLegacyOutputs();
  assert.equal(result.failed.length, 0);
  assert.equal(result.moved.length, 4);

  assert.equal(
    await fs.readFile(path.join(PATHS.monthlyDir, '2026-11-月報表', '2026-11-心電圖-人工判定.xlsx'), 'utf8'),
    '使用者填過的',
    '填過的判定要原封不動搬過去',
  );
  assert.ok(await exists(path.join(PATHS.trafficDir, '2026-11-二級以上因交通事故救護案件.xlsx')));
  assert.ok(await exists(path.join(PATHS.openCasesDir, '2026-09-01至2026-09-30-未結案案件統整.xlsx')));
  assert.ok(await exists(path.join(PATHS.revisionReportDir, '2026-11-01至2026-11-30', '解鎖修改紀錄_2026-11-01至2026-11-30.xlsx')));
  // 舊位置清空，進度檔留在原處（續跑要用）。
  assert.equal(await exists(path.join(PATHS.outDir, '2026-11-月報表')), false);
  assert.ok(await exists(path.join(PATHS.internalDir, '2026-09-01至2026-09-30-未結案案件統整進度.json')));
  assert.equal(await exists(legacyRevisionDir), false, '搬空的舊資料夾要拿掉');

  // 第二次沒東西可搬，也不出錯。
  const again = await migrateLegacyOutputs();
  assert.deepEqual([again.moved.length, again.failed.length], [0, 0]);
});

test('新位置已經有同名的就不搬、不覆蓋，而且會擋下月報表', async (context) => {
  await withTemporaryDirs(context);
  await writeFile(path.join(PATHS.outDir, '2026-11-月報表', '2026-11-心電圖-人工判定.xlsx'), '舊的');
  await writeFile(path.join(PATHS.monthlyDir, '2026-11-月報表', '2026-11-心電圖-人工判定.xlsx'), '新的');

  const result = await migrateLegacyOutputs();
  assert.equal(result.failed.length, 1);
  assert.match(result.failed[0].reason, /沒有覆蓋/);
  assert.equal(
    await fs.readFile(path.join(PATHS.monthlyDir, '2026-11-月報表', '2026-11-心電圖-人工判定.xlsx'), 'utf8'),
    '新的',
  );
  assert.ok(await exists(path.join(PATHS.outDir, '2026-11-月報表')), '舊的也要留著，讓使用者自己比對');

  assert.throws(() => assertMigrated(result, ['monthly']), /還沒搬進功能資料夾/);
  assert.doesNotThrow(() => assertMigrated(result, ['revisionReport']), '別的功能不受影響');
});

test('操作備忘只是副本：新位置已經有了就刪掉舊的，不擋', async (context) => {
  await withTemporaryDirs(context);
  await writeFile(path.join(PATHS.reportDir, '月度報表怎麼跑.md'), '舊副本');
  await writeFile(path.join(PATHS.monthlyDir, '月度報表怎麼跑.md'), '新副本');

  const result = await migrateLegacyOutputs();
  assert.equal(result.failed.length, 0);
  assert.equal(await exists(path.join(PATHS.reportDir, '月度報表怎麼跑.md')), false);
  assert.equal(await fs.readFile(path.join(PATHS.monthlyDir, '月度報表怎麼跑.md'), 'utf8'), '新副本');
});

test('只搬指定的功能（解鎖修改紀錄匯出時只搬它自己的）', async (context) => {
  const legacyRevisionDir = await withTemporaryDirs(context);
  await writeFile(path.join(PATHS.outDir, '2026-11-月報表', 'a.txt'));
  await writeFile(path.join(legacyRevisionDir, '2026-11-01至2026-11-30', 'b.xlsx'));

  const result = await migrateLegacyOutputs({ features: ['revisionReport'] });
  assert.deepEqual(result.moved.map((move) => move.feature), ['revisionReport']);
  assert.ok(await exists(path.join(PATHS.outDir, '2026-11-月報表')), '月報表那包這次不動');
});
