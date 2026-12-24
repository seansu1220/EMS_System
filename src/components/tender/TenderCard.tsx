/** 一個標案一張卡片：歷年預算與核銷、時間與核銷的進度比較、重大日期時間軸。 */
import { useState } from 'react';
import { TENDER_COLORS, TENDER_LAG_PERCENT, TENDER_SOON_DAYS } from '../../config/tenders';
import { formatNumber, formatPeriod } from '../../lib/datasetValue';
import {
  buildTimeline,
  defaultYearOf,
  describeDays,
  describeExtension,
  formatMoney,
  moneyOf,
  nextMilestone,
  progressOf,
} from '../../lib/tenderLogic';
import type { Tender, TenderYear } from '../../types/tender';
import type { AppUser } from '../../types/user';
import { Badge, Button, Card } from '../ui';
import { TenderExpenses } from './TenderExpenses';
import { TenderFormDialog } from './TenderFormDialog';
import { TenderMoneyBars } from './TenderMoneyBars';
import { TenderTimelineView } from './TenderTimelineView';

/** 收合狀態記在這台電腦的瀏覽器；無法使用時（例如無痕模式）只在這次有效。 */
const collapsedKey = (tenderId: string) => `ems-tender-collapsed-${tenderId}`;

function readCollapsed(tenderId: string): boolean {
  try {
    return localStorage.getItem(collapsedKey(tenderId)) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(tenderId: string, collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(collapsedKey(tenderId), '1');
    else localStorage.removeItem(collapsedKey(tenderId));
  } catch {
    // 記不住只影響下次打開是否收合，不必打斷使用者。
  }
}

function NextDate({ year, today }: { year: TenderYear; today: string }) {
  const next = nextMilestone(year, today);
  if (!next) return null;
  return (
    <Badge tone={next.days <= TENDER_SOON_DAYS ? 'amber' : 'slate'}>
      {next.milestone.name} {formatPeriod(next.milestone.date)}，{describeDays(next.days)}
    </Badge>
  );
}

/** 時間走了多少、錢用了多少，兩條上下對齊著比。 */
function ProgressCompare({ year, today }: { year: TenderYear; today: string }) {
  const progress = progressOf(year, today);
  const money = moneyOf(year);
  if (!progress && money.spentPercent === null) return null;
  const lag = progress && money.spentPercent !== null ? progress.percent - money.spentPercent : 0;
  const rows = [
    progress && {
      label: '履約時間',
      percent: progress.percent,
      color: '#64748b',
      text: progress.elapsedDays === 0 ? '還沒開始' : `第 ${progress.elapsedDays} 天，共 ${progress.totalDays} 天`,
    },
    money.spentPercent !== null && {
      label: '已核銷',
      percent: money.spentPercent,
      color: money.spentPercent > 100 ? TENDER_COLORS.over : TENDER_COLORS.spent,
      text: (money.remaining ?? 0) >= 0
        ? `${formatMoney(money.spent)}，還剩 ${formatMoney(money.remaining ?? 0)}`
        : `${formatMoney(money.spent)}，超支 ${formatMoney(-(money.remaining ?? 0))}`,
    },
  ].filter((row) => row !== null && row !== false);

  return (
    <div className="space-y-1.5">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-x-3 text-sm md:grid-cols-[4.5rem_1fr_3.5rem_18rem]">
          <span className="text-slate-600">{row.label}</span>
          <span className="block h-2.5 overflow-hidden rounded bg-slate-100">
            <span className="block h-full rounded" style={{ width: `${Math.min(100, row.percent)}%`, backgroundColor: row.color }} />
          </span>
          <span className="text-right font-semibold tabular-nums text-slate-800">{formatNumber(row.percent, 0)}%</span>
          <span className="col-start-2 col-end-4 text-xs tabular-nums text-slate-600 md:col-start-4 md:col-end-5">{row.text}</span>
        </div>
      ))}
      {lag >= TENDER_LAG_PERCENT && (
        <p className="text-sm font-medium text-amber-700">
          {money.spent === 0
            ? '履約時間已經走了一段，還沒有核銷紀錄。'
            : `核銷比履約時間落後 ${formatNumber(lag, 0)} 個百分點。`}
        </p>
      )}
    </div>
  );
}

export function TenderCard({
  tender,
  today,
  user,
  isAdmin,
}: {
  tender: Tender;
  today: string;
  user: AppUser;
  isAdmin: boolean;
}) {
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const [showsExpenses, setShowsExpenses] = useState(false);
  const [dialog, setDialog] = useState<'edit' | 'addYear' | null>(null);
  const [collapsed, setCollapsed] = useState(() => readCollapsed(tender.id));
  const year = tender.years.find((each) => each.year === pickedYear) ?? defaultYearOf(tender, today.slice(0, 4));

  const toggle = () => {
    writeCollapsed(tender.id, !collapsed);
    setCollapsed(!collapsed);
  };
  const timeline = year ? buildTimeline(year, today) : null;
  const extension = year ? describeExtension(year) : null;
  const spentPercent = year ? moneyOf(year).spentPercent : null;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="min-w-0">
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={toggle}
            className="flex items-center gap-1.5 text-left font-semibold text-slate-800"
          >
            <span aria-hidden className="text-xs text-slate-400">{collapsed ? '▶' : '▼'}</span>
            {tender.name}
          </button>
        </h3>
        {tender.archived && <Badge>已封存</Badge>}
        {collapsed && spentPercent !== null && (
          <span className="text-sm text-slate-600">已核銷 {formatNumber(spentPercent, 0)}%</span>
        )}
        {year && <NextDate year={year} today={today} />}
        {!collapsed && (
          <div className="ml-auto flex flex-wrap gap-2">
            {year && (
              <Button variant={showsExpenses ? 'primary' : 'secondary'} aria-pressed={showsExpenses} onClick={() => setShowsExpenses(!showsExpenses)}>
                {showsExpenses ? '收起核銷' : '記核銷'}
              </Button>
            )}
            {year && <Button variant="secondary" onClick={() => setDialog('edit')}>修改</Button>}
            <Button variant="secondary" onClick={() => setDialog('addYear')}>＋ 年度</Button>
          </div>
        )}
      </div>
      {!collapsed && (
        <div className="mt-3 space-y-5">
          {year && <TenderMoneyBars years={tender.years} selectedYear={year.year} onSelect={setPickedYear} />}
          {year && showsExpenses && (
            <TenderExpenses key={year.year} tenderId={tender.id} year={year} today={today} user={user} />
          )}
          {year && <ProgressCompare year={year} today={today} />}
          {timeline
            ? <TenderTimelineView timeline={timeline} />
            : <p className="text-sm text-slate-500">還沒填日期。按「修改」補上決標、履約期限等日期，就會畫出時間軸。</p>}
          {(extension || tender.note) && (
            <div className="space-y-1 text-sm text-slate-600">
              {extension && <p>{extension}</p>}
              {tender.note && <p className="whitespace-pre-wrap">{tender.note}</p>}
            </div>
          )}
        </div>
      )}
      {dialog && (
        <TenderFormDialog
          tender={tender}
          year={dialog === 'edit' ? year : null}
          user={user}
          isAdmin={isAdmin}
          onClose={(savedYear) => {
            if (savedYear) setPickedYear(savedYear);
            setDialog(null);
          }}
        />
      )}
    </Card>
  );
}
