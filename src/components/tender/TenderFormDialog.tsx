/** 新增標案、修改某一年度、加一個新年度共用的對話框。只有名稱必填，其他知道多少填多少。 */
import { useState } from 'react';
import { ROC_YEAR_OFFSET } from '../../config/constants';
import { TENDER_LIMITS, TENDER_MILESTONES } from '../../config/tenders';
import { formatPeriod, parseNumberText } from '../../lib/datasetValue';
import { createYearDraft, validateTender } from '../../lib/tenderLogic';
import { createTender, deleteTender, saveTenderYear, setTenderArchived } from '../../services/tenderService';
import type { Tender, TenderMilestone, TenderYearDraft } from '../../types/tender';
import type { AppUser } from '../../types/user';
import { DatasetDialog } from '../dataset/DatasetDialog';
import { Button, ErrorBanner, FieldLabel, INPUT_BASE_CLASS, INPUT_CLASS, TEXTAREA_CLASS } from '../ui';

const isFixed = (milestone: TenderMilestone) => TENDER_MILESTONES.some(({ id }) => id === milestone.id);

export function TenderFormDialog({
  tender,
  year,
  user,
  isAdmin,
  onClose,
}: {
  /** 新增標案為 null。 */
  tender: Tender | null;
  /** 要改的年度；新增標案或加新年度為 null。 */
  year: TenderYearDraft | null;
  user: AppUser;
  isAdmin: boolean;
  onClose: (savedYear?: string) => void;
}) {
  const thisYear = new Date().getFullYear();
  const takenYears = new Set(tender?.years.map((each) => each.year));
  const yearOptions = Array.from(
    { length: TENDER_LIMITS.yearsBack + TENDER_LIMITS.yearsAhead + 1 },
    (_unused, index) => String(thisYear + TENDER_LIMITS.yearsAhead - index),
  ).filter((each) => !takenYears.has(each));
  const latest = tender?.years[tender.years.length - 1] ?? null;
  const [draft, setDraft] = useState<TenderYearDraft>(() => {
    if (year) return year;
    const next = latest ? String(Number(latest.year) + 1) : String(thisYear);
    return createYearDraft(yearOptions.includes(next) ? next : yearOptions[0], latest);
  });
  const [name, setName] = useState(tender?.name ?? '');
  const [note, setNote] = useState(tender?.note ?? '');
  const [budgetText, setBudgetText] = useState(draft.budget === null ? '' : String(draft.budget));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const changeMilestone = (id: string, changes: Partial<TenderMilestone>) =>
    setDraft({ ...draft, milestones: draft.milestones.map((each) => (each.id === id ? { ...each, ...changes } : each)) });

  /** 執行後關閉；失敗就留在原地顯示原因。 */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose(draft.year);
    } catch (actionError) {
      setError((actionError as Error).message);
      setBusy(false);
    }
  }

  function handleSave() {
    const budget = budgetText.trim() === '' ? null : parseNumberText(budgetText, '元');
    const next = { ...draft, budget };
    const problem = budget === null && budgetText.trim() !== ''
      ? `預算看不懂「${budgetText}」，請只填數字。`
      : validateTender(name, next);
    if (problem) {
      setError(problem);
      return;
    }
    void run(() => (tender ? saveTenderYear(tender.id, name, note, next, user) : createTender(name, note, next, user)));
  }

  const title = !tender ? '新增標案' : year ? `${tender.name}：${formatPeriod(year.year)}` : `${tender.name}：加一個年度`;
  return (
    <DatasetDialog title={title} onClose={() => onClose()}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          handleSave();
        }}
      >
        <div>
          <FieldLabel htmlFor="tender-name" required>標案名稱</FieldLabel>
          <input id="tender-name" type="text" className={INPUT_CLASS} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="tender-year">年度</FieldLabel>
            {year ? (
              <p className="py-2 text-sm text-slate-800">{formatPeriod(year.year)}</p>
            ) : (
              <select
                id="tender-year"
                className={INPUT_CLASS}
                value={draft.year}
                onChange={(event) => setDraft({ ...draft, year: event.target.value })}
              >
                {yearOptions.map((each) => (
                  <option key={each} value={each}>{Number(each) - ROC_YEAR_OFFSET} 年</option>
                ))}
              </select>
            )}
          </div>
          <div>
            <FieldLabel htmlFor="tender-budget">預算額度（元）</FieldLabel>
            <input
              id="tender-budget"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="例如 1200000"
              className={INPUT_CLASS}
              value={budgetText}
              onChange={(event) => setBudgetText(event.target.value)}
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">
            重大日期 <span className="text-xs font-normal text-slate-500">知道的先填，其他之後再補</span>
          </legend>
          {draft.milestones.map((milestone) => (
            <div key={milestone.id} className="flex flex-wrap items-center gap-2">
              {isFixed(milestone) ? (
                <label htmlFor={`date-${milestone.id}`} className="w-40 text-sm text-slate-700">{milestone.name}</label>
              ) : (
                <input
                  type="text"
                  aria-label="日期名稱"
                  placeholder="名稱，例如：第 1 批驗收"
                  className={`${INPUT_BASE_CLASS} w-40`}
                  value={milestone.name}
                  onChange={(event) => changeMilestone(milestone.id, { name: event.target.value })}
                />
              )}
              <input
                id={`date-${milestone.id}`}
                type="date"
                aria-label={`${milestone.name || '自訂'}日期`}
                className={INPUT_BASE_CLASS}
                value={milestone.date}
                onChange={(event) => changeMilestone(milestone.id, { date: event.target.value })}
              />
              {milestone.date && <span className="text-xs text-slate-500">民國 {formatPeriod(milestone.date)}</span>}
              {!isFixed(milestone) && (
                <button
                  type="button"
                  className="rounded px-2 py-1 text-sm text-red-500 hover:bg-red-50"
                  onClick={() => setDraft({ ...draft, milestones: draft.milestones.filter((each) => each.id !== milestone.id) })}
                >
                  移除
                </button>
              )}
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setDraft({
                ...draft,
                milestones: [...draft.milestones, { id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), name: '', date: '' }],
              })}
          >
            ＋ 加日期
          </Button>
        </fieldset>

        <div>
          <FieldLabel htmlFor="tender-extension">後擴</FieldLabel>
          <select
            id="tender-extension"
            className={`${INPUT_BASE_CLASS} w-48`}
            value={draft.extensionYears ?? ''}
            onChange={(event) =>
              setDraft({ ...draft, extensionYears: event.target.value === '' ? null : Number(event.target.value) })}
          >
            <option value="">還不確定</option>
            <option value="0">沒有</option>
            {Array.from({ length: TENDER_LIMITS.maxExtensionYears }, (_unused, index) => index + 1).map((count) => (
              <option key={count} value={count}>有，最多 {count} 年</option>
            ))}
          </select>
        </div>

        <div>
          <FieldLabel htmlFor="tender-note" optional>備註</FieldLabel>
          <textarea id="tender-note" rows={2} className={TEXTAREA_CLASS} value={note} onChange={(event) => setNote(event.target.value)} />
        </div>

        <ErrorBanner message={error} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={busy}>{tender ? '儲存' : '新增標案'}</Button>
          <Button type="button" variant="secondary" onClick={() => onClose()}>取消</Button>
          {tender && year && (
            <span className="ml-auto flex gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => run(() => setTenderArchived(tender.id, !tender.archived, user))}
              >
                {tender.archived ? '恢復這個標案' : '封存這個標案'}
              </Button>
              {isAdmin && (
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`確定刪除「${tender.name}」？所有年度的預算、日期和核銷紀錄都會刪除，無法復原。`)) {
                      void run(() => deleteTender(tender.id));
                    }
                  }}
                >
                  刪除
                </Button>
              )}
            </span>
          )}
        </div>
      </form>
    </DatasetDialog>
  );
}
