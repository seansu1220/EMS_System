/**
 * 標案的時間軸：每個重大日期照實際間隔排開，標出今天與履約期間。
 * 電腦上橫的看；手機太窄放不下標籤，改成直的一列一個日期。
 */
import { TENDER_COLORS, TENDER_SOON_DAYS } from '../../config/tenders';
import { formatPeriod } from '../../lib/datasetValue';
import { describeDays } from '../../lib/tenderLogic';
import type { TenderTimeline, TimelinePoint } from '../../types/tender';

/** 一排標籤的高度、第一排標籤與圓點中心離頂端多遠（px）。 */
const LANE_HEIGHT = 56;
const LABEL_TOP = 52;
const DOT_CENTER = 32;

function daysTone(days: number): string {
  if (days < 0) return 'text-slate-400';
  return days <= TENDER_SOON_DAYS ? 'font-medium text-amber-700' : 'text-slate-500';
}

function Dot({ passed }: { passed: boolean }) {
  return (
    <span
      className="block h-3.5 w-3.5 rounded-full border-2 ring-2 ring-white"
      style={{ borderColor: TENDER_COLORS.spent, backgroundColor: passed ? TENDER_COLORS.spent : '#fff' }}
    />
  );
}

function PointLabel({ point }: { point: TimelinePoint }) {
  return (
    <>
      <span className="max-w-28 truncate text-sm font-medium text-slate-800" title={point.name}>{point.name}</span>
      <span className="whitespace-nowrap text-xs tabular-nums text-slate-600">{formatPeriod(point.date)}</span>
      <span className={`whitespace-nowrap text-xs ${daysTone(point.daysFromToday)}`}>{describeDays(point.daysFromToday)}</span>
    </>
  );
}

export function TenderTimelineView({ timeline }: { timeline: TenderTimeline }) {
  const { points, laneCount, todayPosition, period } = timeline;
  return (
    <>
      <div className="relative hidden md:block" style={{ height: LABEL_TOP + laneCount * LANE_HEIGHT }}>
        {todayPosition !== null && (
          <div className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `${todayPosition}%` }}>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-xs font-medium text-white">今天</span>
            <span className="h-4 w-0.5 bg-slate-800" />
          </div>
        )}
        <div className="absolute inset-x-0 top-[30px] h-1 rounded bg-slate-200" />
        {period && (
          <div
            className="absolute top-[28px] h-2 rounded opacity-40"
            style={{ left: `${period.from}%`, width: `${period.to - period.from}%`, backgroundColor: TENDER_COLORS.spent }}
            title="履約期間"
          />
        )}
        {/* 圓點連到標籤的線先畫，文字才會蓋在線上面。 */}
        <svg className="absolute inset-0 h-full w-full" aria-hidden>
          {points.map((point) => (
            <line
              key={point.id}
              x1={`${point.position}%`}
              y1={DOT_CENTER}
              x2={`${point.labelPosition}%`}
              y2={LABEL_TOP + point.lane * LANE_HEIGHT}
              stroke="#94a3b8"
            />
          ))}
        </svg>
        <ol>
          {points.map((point) => (
            <li key={point.id}>
              <span className="absolute top-[25px] -translate-x-1/2" style={{ left: `${point.position}%` }}>
                <Dot passed={point.daysFromToday <= 0} />
              </span>
              <span
                className="absolute flex -translate-x-1/2 flex-col items-center bg-white text-center leading-tight"
                style={{ left: `${point.labelPosition}%`, top: LABEL_TOP + point.lane * LANE_HEIGHT }}
              >
                <PointLabel point={point} />
              </span>
            </li>
          ))}
        </ol>
      </div>
      <ol className="space-y-2 border-l-2 border-slate-200 pl-4 md:hidden">
        {points.map((point, index) => {
          const isFirstUpcoming = point.daysFromToday > 0 && (points[index - 1]?.daysFromToday ?? -1) <= 0;
          return (
            <li key={point.id}>
              {isFirstUpcoming && todayPosition !== null && (
                <p className="relative mb-2 text-xs font-medium text-slate-800 before:absolute before:-left-4 before:top-1/2 before:h-0.5 before:w-3 before:bg-slate-800">
                  今天
                </p>
              )}
              <div className="relative flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="absolute -left-6 top-0.5"><Dot passed={point.daysFromToday <= 0} /></span>
                <PointLabel point={point} />
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}
