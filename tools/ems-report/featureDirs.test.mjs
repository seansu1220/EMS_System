/** 各功能的產出放哪裡：專案與可攜版兩種擺法（v1.69.0）。 */
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { FEATURE_FOLDER_NAMES, resolveFeatureDir } from './config.mjs';

const root = path.resolve('某處');

test('專案裡：產出放在 捷徑/{功能}/', () => {
  const toolDir = path.join(root, 'tools', 'ems-report');
  assert.equal(resolveFeatureDir(toolDir, 'monthly'), path.join(root, '捷徑', '月度報表'));
  assert.equal(resolveFeatureDir(toolDir, 'stemi'), path.join(root, '捷徑', '心電圖STEMI篩檢'));
});

test('可攜版：產出放在分類資料夾裡，不會掉進 program/', () => {
  const toolDir = path.join(root, 'EMS工具', 'program');
  assert.equal(resolveFeatureDir(toolDir, 'monthly'), path.join(root, 'EMS工具', '報表', '月度報表'));
  assert.equal(resolveFeatureDir(toolDir, 'stemi'), path.join(root, 'EMS工具', 'STEMI篩檢', '心電圖STEMI篩檢'));
  for (const feature of Object.keys(FEATURE_FOLDER_NAMES)) {
    assert.ok(!resolveFeatureDir(toolDir, feature).includes('program'), feature);
  }
});

test('其他擺法（舊的平放可攜版）：放在程式旁邊', () => {
  const toolDir = path.join(root, 'EMS工具');
  assert.equal(resolveFeatureDir(toolDir, 'traffic'), path.join(toolDir, '二級以上因交通事故救護案件'));
});
