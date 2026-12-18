/**
 * 心電圖 STEMI 篩檢的單元測試（純函式與 Excel 組裝，不需網路與瀏覽器）。
 * 執行：npm run tool:ems:test
 *
 * 測試資料全部是虛構的（TEMSIS 用 T 開頭加流水號），不含任何真實個案。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  CONCLUSION,
  FILE_KIND,
  SOURCE,
  TEXT_VERDICT,
  assessAiRows,
  classifyFileText,
  concludeFromFiles,
  detectStemi,
  finalConclusion,
  isPendingAiValue,
  monthRangeOfTemsis,
  needsReview,
  parseStemiDecision,
  prepareReportOutcomes,
  reassessFromStoredAi,
  summarizeByMonth,
  tallyAiValues,
  toAiOnlyOutcome,
} from './ekgStemi.mjs';
import { buildStemiWorkbook, readDecisionSheet, stemiReportPath } from './ekgStemiReport.mjs';
import {
  buildMonthOrDateRange,
  exceedsQueryLimit,
  parseUserMonthOrDate,
  rocMonthText,
  splitRangeByMonth,
} from './dateRange.mjs';
import { SITE, STEMI } from './config.mjs';

test('detectStemi：明寫 STEMI 的各種寫法都認得', () => {
  for (const text of ['STEMI', '疑似STEMI', '***STEMI***', 'ＳＴＥＭＩ', 'ST elevation MI', 'ST段上升型心肌梗塞', 'R/O STEMI', '{"STEMI": true}']) {
    assert.equal(detectStemi(text).verdict, TEXT_VERDICT.stemi, text);
  }
});

test('detectStemi：否定寫法不能算成 STEMI', () => {
  for (const text of ['NSTEMI', 'Non-STEMI', 'N-STEMI', 'NO STEMI', '無STEMI', '非 STEMI', 'STEMI: No', 'STEMI(-)', 'STEMI 陰性', 'STEMI:否', '{"STEMI": false}', 'Normal ECG, no STEMI', 'Non ST-elevation myocardial infarction']) {
    assert.equal(detectStemi(text).verdict, TEXT_VERDICT.negated, text);
  }
});

test('detectStemi：黏在其他字裡的不算，沒提到就是 none', () => {
  assert.equal(detectStemi('{"isSTEMI":true}').verdict, TEXT_VERDICT.none, 'JSON 欄名不算');
  assert.equal(detectStemi('Sinus rhythm').verdict, TEXT_VERDICT.none);
  assert.equal(detectStemi('First elevation').verdict, TEXT_VERDICT.none, 'FIRST 裡的 ST 不算');
  assert.equal(detectStemi('').verdict, TEXT_VERDICT.none);
});

test('detectStemi：ACUTE MI、急性心肌梗塞只算疑似；照片的誤讀只在 ocr 時才認', () => {
  assert.equal(detectStemi('*** ACUTE MI ***').verdict, TEXT_VERDICT.weak);
  assert.equal(detectStemi('急性心肌梗塞').verdict, TEXT_VERDICT.weak);
  assert.equal(detectStemi('NO ACUTE MI').verdict, TEXT_VERDICT.negated);
  assert.equal(detectStemi('*** 5TEM1 ***', { ocr: true }).verdict, TEXT_VERDICT.stemi);
  assert.equal(detectStemi('*** 5TEM1 ***').verdict, TEXT_VERDICT.none);
  assert.equal(detectStemi('NSTEMI 且另一段寫 STEMI').verdict, TEXT_VERDICT.stemi, '同時出現時寧可列出來');
});

test('isPendingAiValue：判讀中、失敗、空白算還沒判讀；英文代號只認完全相等', () => {
  for (const value of ['', '  ', '判讀中', '判讀失敗', '尚未判讀', 'N/A', 'NA', '-', '無']) {
    assert.equal(isPendingAiValue(value), true, value);
  }
  for (const value of ['SIGNAL ARTIFACT', 'Sinus rhythm', '正常竇性心律', 'Non-STEMI']) {
    assert.equal(isPendingAiValue(value), false, value);
  }
});

test('assessAiRows：有 STEMI 就算；有結果但不是就採用 AI；都沒結果要看上傳', () => {
  const stemi = assessAiRows([{ time: '10:01', status: '判讀完成', result: 'Normal' }, { time: '10:05', status: '判讀完成', result: 'STEMI' }]);
  assert.equal(stemi.conclusion, CONCLUSION.stemi);
  assert.match(stemi.reason, /10:05/);

  assert.equal(assessAiRows([{ time: '', status: '判讀完成', result: 'Non-STEMI' }]).conclusion, CONCLUSION.notStemi);
  assert.equal(assessAiRows([{ time: '', status: '', result: 'Sinus tachycardia' }]).conclusion, CONCLUSION.notStemi);
  assert.equal(assessAiRows([{ time: '', status: '', result: 'Acute MI' }]).conclusion, CONCLUSION.suspect);

  const pending = assessAiRows([{ time: '', status: '判讀中', result: '' }]);
  assert.equal(pending.conclusion, CONCLUSION.noResult);
  assert.match(pending.reason, /判讀中/);
  assert.equal(assessAiRows([]).conclusion, CONCLUSION.noResult);
});

test('classifyFileText：看得出是心電圖但沒寫 STEMI＝clear；照片讀不出字＝unclear', () => {
  assert.equal(classifyFileText('*** STEMI ***', { ocr: true, looksLikeEcg: true }).kind, FILE_KIND.stemi);
  assert.equal(classifyFileText('I II III aVR', { ocr: true, looksLikeEcg: true }).kind, FILE_KIND.clear);
  assert.equal(classifyFileText('', { ocr: true, looksLikeEcg: false }).kind, FILE_KIND.unclear);
  assert.equal(classifyFileText('HR 88 BPM', { ocr: true, looksLikeEcg: false }).kind, FILE_KIND.unclear);
  assert.equal(classifyFileText('出勤紀錄', { ocr: false, looksLikeEcg: false }).kind, FILE_KIND.notEcg);
  assert.equal(classifyFileText('{"interpretation":"Non-STEMI"}', { ocr: false, looksLikeEcg: true }).kind, FILE_KIND.negated);
});

test('concludeFromFiles：STEMI 優先；有看清楚的心電圖時，讀不清楚的現場照片不讓整件變無法判定', () => {
  const file = (kind) => ({ fileName: 'a.jpg', fileType: '案件影音', uploadTime: '10:00', manualAdded: true, kind, why: kind });
  assert.equal(concludeFromFiles([file(FILE_KIND.clear), file(FILE_KIND.stemi)]).conclusion, CONCLUSION.stemi);
  assert.equal(concludeFromFiles([file(FILE_KIND.weak), file(FILE_KIND.clear)]).conclusion, CONCLUSION.suspect);
  assert.equal(concludeFromFiles([file(FILE_KIND.unclear), file(FILE_KIND.clear)]).conclusion, CONCLUSION.notStemi);
  assert.equal(concludeFromFiles([file(FILE_KIND.unclear)]).conclusion, CONCLUSION.unknown);
  assert.equal(concludeFromFiles([file(FILE_KIND.failed)]).conclusion, CONCLUSION.unknown);
  assert.equal(concludeFromFiles([file(FILE_KIND.notEcg), file(FILE_KIND.skipped)]).conclusion, CONCLUSION.noResult);
  assert.equal(concludeFromFiles([]).conclusion, CONCLUSION.noResult);
});

test('parseStemiDecision／finalConclusion：人工判定蓋掉程式的結論', () => {
  assert.equal(parseStemiDecision('stemi'), STEMI.decisions.stemi);
  assert.equal(parseStemiDecision(' 不是 '), STEMI.decisions.notStemi);
  assert.equal(parseStemiDecision(''), null);
  assert.equal(parseStemiDecision('再看看'), 'unreadable');

  const outcome = { conclusion: CONCLUSION.unknown, source: SOURCE.upload, manual: { decision: STEMI.decisions.stemi } };
  assert.deepEqual(finalConclusion(outcome), { conclusion: CONCLUSION.stemi, source: SOURCE.manual });
  assert.equal(finalConclusion({ ...outcome, manual: null }).conclusion, CONCLUSION.unknown);
  assert.equal(needsReview({ conclusion: CONCLUSION.notStemi, failed: true }), true, '執行出錯要列');
  assert.equal(needsReview({ conclusion: CONCLUSION.notStemi, failed: false }), false);
});

/** 虛構的一件結果。 */
function fakeOutcome(temsis, month, conclusion, source, extra = {}) {
  return {
    temsis, squad: '測試分隊', caseDate: `${month}/05 10:00`, month,
    hasProcedure: true, hasTwelveLead: true,
    conclusion, source, matched: conclusion === CONCLUSION.stemi ? 'STEMI' : '', reason: '測試',
    ai: { rows: [], note: '' }, files: [], failed: false, manual: null, logicVersion: STEMI.logicVersion,
    ...extra,
  };
}

test('summarizeByMonth：每月與合計、來源拆開、還沒篩的另算', () => {
  const months = [
    { label: '2025-11', total: 3, cases: [{ temsis: 'T1' }, { temsis: 'T2' }, { temsis: 'T3' }] },
    { label: '2025-12', total: 2, cases: [{ temsis: 'T4' }, { temsis: 'T5' }], queryError: '' },
  ];
  const outcomes = new Map([
    ['T1', fakeOutcome('T1', '2025-11', CONCLUSION.stemi, SOURCE.ai)],
    ['T2', fakeOutcome('T2', '2025-11', CONCLUSION.notStemi, SOURCE.ai)],
    ['T4', fakeOutcome('T4', '2025-12', CONCLUSION.unknown, SOURCE.upload, { manual: { decision: STEMI.decisions.stemi } })],
    ['T5', fakeOutcome('T5', '2025-12', CONCLUSION.stemi, SOURCE.upload)],
  ]);
  const [november, december, total] = summarizeByMonth(months, outcomes);
  assert.equal(november.monthText, '114年11月');
  assert.deepEqual([november.total, november.stemi, november.notStemi, november.unscreened], [3, 1, 1, 1]);
  assert.deepEqual([december.stemi, december.stemiManual, december.stemiUpload], [2, 1, 1]);
  assert.equal(total.month, '合計');
  assert.deepEqual([total.total, total.stemi, total.stemiAi, total.unscreened], [5, 3, 1, 1]);
});

test('tallyAiValues：同一件同一個字樣只算一件，並寫出程式怎麼讀', () => {
  const ai = { rows: [{ time: '', status: '判讀完成', result: 'STEMI' }, { time: '', status: '判讀完成', result: 'Normal' }], note: '' };
  const tally = tallyAiValues([fakeOutcome('T1', '2025-11', CONCLUSION.stemi, SOURCE.ai, { ai })]);
  const done = tally.find((item) => item.value === '判讀完成');
  assert.deepEqual([done.rows, done.cases], [2, 1]);
  assert.equal(tally.find((item) => item.value === 'STEMI').reading, '判成 STEMI');
  assert.equal(tally.find((item) => item.value === 'Normal').reading, '當成 AI 判讀不是 STEMI');
});

test('reassessFromStoredAi：規則改版時，有 AI 結果的用存下來的字樣重算；沒有的要重查', () => {
  const ai = { rows: [{ time: '', status: '', result: 'STEMI' }], note: '' };
  const stale = fakeOutcome('T1', '2025-11', CONCLUSION.notStemi, SOURCE.ai, { ai, logicVersion: 0 });
  const updated = reassessFromStoredAi(stale);
  assert.equal(updated.conclusion, CONCLUSION.stemi);
  assert.equal(updated.logicVersion, STEMI.logicVersion);
  assert.equal(reassessFromStoredAi(fakeOutcome('T2', '2025-11', CONCLUSION.notStemi, SOURCE.upload, { logicVersion: 0 })), null);
  assert.equal(reassessFromStoredAi({ ...stale, failed: true }), null);
});

test('reassessFromStoredAi：只看傳輸紀錄時沒看上傳的那件，重算出 AI 結論後拿掉 uploadsSkipped', () => {
  const ai = { rows: [{ time: '', status: '', result: 'STEMI' }], note: '' };
  const skipped = fakeOutcome('T1', '2025-12', CONCLUSION.noResult, SOURCE.none, { ai, logicVersion: 0, uploadsSkipped: true });
  const updated = reassessFromStoredAi(skipped);
  assert.equal(updated.conclusion, CONCLUSION.stemi);
  assert.equal('uploadsSkipped' in updated, false, 'AI 有結論就不必看上傳');
  assert.equal(skipped.uploadsSkipped, true, '不改到原物件');
  const stillPending = fakeOutcome('T2', '2025-12', CONCLUSION.noResult, SOURCE.none, { logicVersion: 0, uploadsSkipped: true });
  assert.equal(reassessFromStoredAi(stillPending), null, 'AI 還是沒結論的照舊回 null（呼叫端重查）');
});

/** 傳輸紀錄的一列（虛構）。 */
function aiRow(status, result) {
  return { time: '10:00', status, result };
}

test('toAiOnlyOutcome：AI 寫 STEMI 的照算，來源傳輸紀錄 AI', () => {
  const ai = { rows: [aiRow('成功', 'STEMI')], note: '' };
  const converted = toAiOnlyOutcome(fakeOutcome('T1', '2025-12', CONCLUSION.stemi, SOURCE.ai, { ai }));
  assert.equal(converted.conclusion, CONCLUSION.stemi);
  assert.equal(converted.source, SOURCE.ai);
  assert.match(converted.matched, /STEMI/);
});

test('toAiOnlyOutcome：狀態成功＋判讀空白，原本上傳看到 STEMI → 換算成非 STEMI，不改到原物件', () => {
  const files = [{ fileName: 'a.json', fileType: '12導程心電圖', uploadTime: '10:00', manualAdded: false, kind: FILE_KIND.stemi, why: '檔案內容讀到「STEMI」' }];
  const original = fakeOutcome('T2', '2026-01', CONCLUSION.stemi, SOURCE.upload, { ai: { rows: [aiRow('成功', ''), aiRow('成功', '')], note: '' }, files });
  const snapshot = structuredClone(original);
  const converted = toAiOnlyOutcome(original);
  assert.equal(converted.conclusion, CONCLUSION.notStemi);
  assert.equal(converted.source, SOURCE.ai);
  assert.equal(converted.matched, '');
  assert.deepEqual(converted.files, []);
  assert.match(converted.reason, /AI 判讀狀態「成功」/);
  assert.deepEqual(original, snapshot, '原物件不能被改');
});

test('toAiOnlyOutcome：AI 兩欄空白、只有判讀中／失敗 → 查無判讀結果', () => {
  const blank = toAiOnlyOutcome(fakeOutcome('T3', '2025-11', CONCLUSION.stemi, SOURCE.upload, {
    ai: { rows: [], note: '傳輸紀錄有 1 列傳了心電圖（EKG 欄有值），但 AI 兩欄都是空白', ekgRows: 1 },
  }));
  assert.equal(blank.conclusion, CONCLUSION.noResult);
  assert.equal(blank.source, SOURCE.none);
  assert.match(blank.reason, /^傳輸紀錄有 1 列傳了心電圖.*（只看傳輸紀錄，沒有看上傳）$/);

  const pending = toAiOnlyOutcome(fakeOutcome('T4', '2025-12', CONCLUSION.notStemi, SOURCE.upload, {
    ai: { rows: [aiRow('判讀中', ''), aiRow('判讀失敗', '')], note: '' },
  }));
  assert.equal(pending.conclusion, CONCLUSION.noResult);
  assert.match(pending.reason, /判讀中/);
  assert.match(pending.reason, /（只看傳輸紀錄，沒有看上傳）$/);
});

test('toAiOnlyOutcome：執行出錯原樣回傳；人工判定不採用', () => {
  const failed = fakeOutcome('T5', '2025-12', CONCLUSION.unknown, SOURCE.none, { failed: true });
  assert.equal(toAiOnlyOutcome(failed), failed);

  const manual = fakeOutcome('T6', '2025-12', CONCLUSION.unknown, SOURCE.upload, {
    ai: { rows: [aiRow('成功', '')], note: '' }, manual: { decision: STEMI.decisions.stemi },
  });
  const converted = toAiOnlyOutcome(manual);
  assert.equal(converted.manual, null);
  assert.deepEqual(finalConclusion(converted), { conclusion: CONCLUSION.notStemi, source: SOURCE.ai });
  assert.deepEqual(manual.manual, { decision: STEMI.decisions.stemi }, '原物件的判定還在');
});

test('prepareReportOutcomes：一般模式把沒看上傳的算還沒篩；只看傳輸紀錄時逐件換算', () => {
  const months = [{ label: '2025-12', total: 3, cases: [{ temsis: 'T1' }, { temsis: 'T2' }, { temsis: 'T3' }] }];
  const outcomes = new Map([
    ['T1', fakeOutcome('T1', '2025-12', CONCLUSION.stemi, SOURCE.upload, { ai: { rows: [aiRow('成功', '')], note: '' } })],
    ['T2', fakeOutcome('T2', '2025-12', CONCLUSION.noResult, SOURCE.none, { uploadsSkipped: true })],
    ['T3', fakeOutcome('T3', '2025-12', CONCLUSION.noResult, SOURCE.none, { uploadsSkipped: true, manual: { decision: STEMI.decisions.notStemi } })],
  ]);

  const normal = prepareReportOutcomes(outcomes);
  assert.deepEqual([...normal.keys()], ['T1', 'T3'], '有人工判定的留著');
  assert.equal(normal.get('T1'), outcomes.get('T1'), '一般模式不換算');
  const [normalRow] = summarizeByMonth(months, normal);
  assert.deepEqual([normalRow.stemi, normalRow.notStemi, normalRow.noResult, normalRow.unscreened], [1, 1, 0, 1]);

  const aiOnly = prepareReportOutcomes(outcomes, { aiOnly: true });
  const [aiOnlyRow] = summarizeByMonth(months, aiOnly);
  assert.deepEqual([aiOnlyRow.stemi, aiOnlyRow.notStemi, aiOnlyRow.noResult, aiOnlyRow.unscreened], [0, 1, 2, 0]);
  assert.equal(outcomes.size, 3, '不改到傳入的 Map');
});

test('stemiReportPath：只看傳輸紀錄另存一個檔名，試跑時兩個後綴都有', () => {
  const range = buildMonthOrDateRange('114/11', '115/11');
  const name = (trial, aiOnly) => stemiReportPath(range, trial, aiOnly).replace(/^.*[\\/]/, '');
  assert.equal(name(false), `2025-11至2026-11-${STEMI.outputName}.xlsx`);
  assert.equal(name(true), `2025-11至2026-11-${STEMI.outputName}-試跑.xlsx`);
  assert.equal(name(false, true), `2025-11至2026-11-${STEMI.outputName}${STEMI.aiOnlySuffix}.xlsx`);
  assert.equal(name(true, true), `2025-11至2026-11-${STEMI.outputName}-試跑${STEMI.aiOnlySuffix}.xlsx`);
});

test('Excel：只看傳輸紀錄的版本，說明分頁最前面寫這一版的定義', () => {
  const outcomes = [fakeOutcome('T0000000000000000000001', '2025-12', CONCLUSION.notStemi, SOURCE.ai)];
  const months = [{ label: '2025-12', total: 1, cases: [{ temsis: outcomes[0].temsis }] }];
  const summary = summarizeByMonth(months, new Map(outcomes.map((item) => [item.temsis, item])));
  const range = buildMonthOrDateRange('114/12', '114/12');
  const guideText = (aiOnly) => {
    const sheet = buildStemiWorkbook({ range, summary, outcomes, note: '', aiOnly }).getWorksheet('說明');
    return sheet.getColumn(1).values.filter(Boolean).join('\n');
  };
  assert.match(guideText(true), new RegExp(STEMI.aiOnlyDefinition.slice(0, 20)));
  assert.doesNotMatch(guideText(false), /只看傳輸紀錄/);
});

test('monthRangeOfTemsis：前 8 碼是案件日期，回那個月；格式不對回 null', () => {
  // 虛構的流水號（22 碼），不是真實案件。
  assert.deepEqual(monthRangeOfTemsis('2026100510100300000001'), { label: '2026-10', start: '2026-10-01', end: '2026-10-31' });
  assert.deepEqual(monthRangeOfTemsis('  2024021510100300000002\t'), { label: '2024-02', start: '2024-02-01', end: '2024-02-29' }, '前後空白要去掉；閏年 2 月');
  assert.equal(monthRangeOfTemsis('202610051010030000000'), null, '21 碼');
  assert.equal(monthRangeOfTemsis('20261005101003000000012'), null, '23 碼');
  assert.equal(monthRangeOfTemsis('2026100510100300000A01'), null, '含英文字母');
  assert.equal(monthRangeOfTemsis('2026130510100300000001'), null, '月份 13');
  assert.equal(monthRangeOfTemsis('2026000510100300000001'), null, '月份 0');
  assert.equal(monthRangeOfTemsis('1999100510100300000001'), null, '年份不在 2000～2100');
  assert.equal(monthRangeOfTemsis(''), null);
  assert.equal(monthRangeOfTemsis(undefined), null);
});

test('期間：寫月份就好，逐月切開，每段都在系統 3 個月的查詢上限內', () => {
  assert.equal(parseUserMonthOrDate('114/11', 'start'), '2025-11-01');
  assert.equal(parseUserMonthOrDate('115年2月', 'end'), '2026-02-28');
  assert.equal(parseUserMonthOrDate('2025-11', 'end'), '2025-11-30');
  assert.equal(parseUserMonthOrDate('115/09/01', 'end'), '2026-09-01', '寫到日照日期');
  assert.throws(() => parseUserMonthOrDate('114/13', 'start'), /不存在/);

  const range = buildMonthOrDateRange('114/11', '115/11');
  assert.deepEqual(range, { label: '2025-11至2026-11', start: '2025-11-01', end: '2026-11-30' });
  const months = splitRangeByMonth(range);
  assert.equal(months.length, 13);
  assert.equal(months[2].label, '2026-01');
  assert.ok(months.every((month) => !exceedsQueryLimit(month, SITE.queryLimit)));

  const partial = splitRangeByMonth(buildMonthOrDateRange('2025-11-15', '2026-01-10'));
  assert.deepEqual(partial.map((month) => [month.start, month.end]), [
    ['2025-11-15', '2025-11-30'], ['2025-12-01', '2025-12-31'], ['2026-01-01', '2026-01-10'],
  ]);
  assert.equal(rocMonthText('2026-01'), '115年1月');
  assert.throws(() => buildMonthOrDateRange('115/11', '114/11'), /晚於/);
});

test('Excel：分頁齊全、合計在最後一列，「你的判定」寫出去再讀得回來', async () => {
  const outcomes = [
    fakeOutcome('T0000000000000000000001', '2025-11', CONCLUSION.stemi, SOURCE.ai),
    fakeOutcome('T0000000000000000000002', '2025-11', CONCLUSION.suspect, SOURCE.upload),
    fakeOutcome('T0000000000000000000003', '2025-11', CONCLUSION.unknown, SOURCE.upload, { manual: { decision: STEMI.decisions.notStemi } }),
  ];
  const months = [{ label: '2025-11', total: 3, cases: outcomes.map((item) => ({ temsis: item.temsis })) }];
  const summary = summarizeByMonth(months, new Map(outcomes.map((item) => [item.temsis, item])));
  const workbook = buildStemiWorkbook({ range: buildMonthOrDateRange('114/11', '114/11'), summary, outcomes, note: '' });

  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['每月統計', 'STEMI案件', '要你看的', '逐案結果', 'AI判讀字樣統計', '說明']);
  const summarySheet = workbook.getWorksheet('每月統計');
  assert.equal(summarySheet.getRow(summarySheet.rowCount).getCell(1).value, '合計');
  assert.equal(summarySheet.getRow(3).getCell(3).value, 1, '11 月 STEMI 1 件');

  // 使用者在疑似那一件填 STEMI，存檔後讀回來。
  const review = workbook.getWorksheet('要你看的');
  review.eachRow((row, rowNumber) => {
    if (rowNumber > 2 && row.getCell(5).value === 'T0000000000000000000002') row.getCell(9).value = 'STEMI';
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(buffer);
  const decisions = new Map();
  readDecisionSheet(reloaded.getWorksheet('要你看的'), '測試檔', decisions);
  assert.equal(decisions.get('T0000000000000000000002'), STEMI.decisions.stemi);
  assert.equal(decisions.get('T0000000000000000000003'), STEMI.decisions.notStemi, '上次填的會一起寫進新檔');
  assert.equal(decisions.has('T0000000000000000000001'), false, '已判成 STEMI 的不用看');
});
