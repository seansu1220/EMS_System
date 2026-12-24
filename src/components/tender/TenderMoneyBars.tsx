/**
 * 歷年預算與核銷：一年一條，淺色整條是預算、深色是已核銷，全部用同一個比例，直接看得出哪年多。
 * 點一條就切到那一年。
 */
import { TENDER_COLORS } from '../../config/tenders';
import { formatNumber, formatPeriod } from '../../lib/datasetValue';
import { formatMoney, moneyOf } from '../../lib/tenderLogic';
import type { TenderYear } from '../../types/tender';

export function TenderMoneyBars({
  years,
  selectedYear,
  onSelect,
}: {
  years: readonly TenderYear[];
  selectedYear: string;
  onSelect: (year: string) => void;
}) {
  const rows = years.map((year) => ({ year: year.year, money: moneyOf(year) }));
  const largest = Math.max(1, ...rows.map(({ money }) => Math.max(money.budget ?? 0, money.spent)));
  const widthOf = (amount: number) => `${(amount / largest) * 100}%`;

  return (
    <ul className="space-y-1" aria-label="歷年預算與核銷">
      {rows.map(({ year, money }) => {
        const isOver = money.remaining !== null && money.remaining < 0;
        return (
          <li key={year}>
            <button
              type="button"
              aria-pressed={year === selectedYear}
              onClick={() => onSelect(year)}
              className={`grid w-full grid-cols-[4rem_1fr] items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-1.5 text-left md:grid-cols-[4rem_1fr_19rem] ${
                year === selectedYear ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <span className={`text-sm tabular-nums ${year === selectedYear ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                {formatPeriod(year)}
              </span>
              <span className="relative block h-5">
                <span className="absolute inset-y-0 left-0 rounded-r bg-blue-100" style={{ width: widthOf(money.budget ?? 0) }} />
                <span
                  className="absolute inset-y-1 left-0 rounded-r"
                  style={{ width: widthOf(money.spent), backgroundColor: isOver ? TENDER_COLORS.over : TENDER_COLORS.spent }}
                />
              </span>
              <span className="col-start-2 flex flex-wrap gap-x-3 text-xs tabular-nums text-slate-600 md:col-start-3">
                <span className="font-medium text-slate-800">
                  {money.budget === null ? '預算還沒填' : `預算 ${formatMoney(money.budget)}`}
                </span>
                {money.spent > 0 && (
                  <span>
                    已核銷 {formatNumber(money.spent, 0)}
                    {money.spentPercent !== null && `（${formatNumber(money.spentPercent, 0)}%）`}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
