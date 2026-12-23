/**
 * 統計圖（單一數列，不需要圖例）：
 * - 依時間：可加總的量畫柱狀，比率／平均／極值畫折線；沒記的期別留空，折線在那裡斷開。
 * - 依內容：橫向長條，由大到小。
 * 滑鼠移過或用鍵盤移到每一期都看得到數字；完整數字在圖下方的統計表。
 */
import { useEffect, useRef, useState } from 'react';
import { DATASET_CHART, DATASET_LIMITS, NUMBER_DIGITS } from '../../config/datasets';
import { chartScale } from '../../lib/datasetStats';
import { formatNumber } from '../../lib/datasetValue';
import type { StatsRow } from '../../types/dataset';

interface ChartProps {
  rows: readonly StatsRow[];
  title: string;
  formatValue: (value: number | null) => string;
}

/** 量外框寬度，視窗縮放時跟著重畫。 */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** 柱子：上端 4px 圓角、貼基準線那端是直角；負值往下長。 */
function barPath(x: number, width: number, baseline: number, end: number): string {
  const radius = Math.min(4, width / 2, Math.abs(baseline - end));
  const direction = end <= baseline ? 1 : -1;
  return `M${x},${baseline}V${end + radius * direction}Q${x},${end} ${x + radius},${end}`
    + `H${x + width - radius}Q${x + width},${end} ${x + width},${end + radius * direction}V${baseline}Z`;
}

export function TimelineChart({
  rows,
  title,
  formatValue,
  asLine,
}: ChartProps & { asLine: boolean }) {
  const { ref, width: frameWidth } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const { height, padding, color, gridColor } = DATASET_CHART;

  const values = rows.map((row) => row.total);
  const numbers = values.filter((value): value is number => value !== null);
  const scale = chartScale(numbers, !asLine);
  const plotWidth = Math.max(frameWidth - padding.left - padding.right, rows.length * DATASET_CHART.minBandWidth);
  const width = plotWidth + padding.left + padding.right;
  const band = rows.length > 0 ? plotWidth / rows.length : plotWidth;
  const xOf = (index: number) => padding.left + band * (index + 0.5);
  const yOf = (value: number) =>
    padding.top + ((scale.max - value) / (scale.max - scale.min)) * (height - padding.top - padding.bottom);
  const baseline = yOf(Math.max(scale.min, Math.min(0, scale.max)));
  const barWidth = Math.min(DATASET_CHART.maxBarWidth, Math.max(2, band - 2));
  const labelEvery = Math.max(1, Math.ceil(DATASET_CHART.minLabelSpacing / band));

  const lastIndex = values.reduce<number>((last, value, index) => (value === null ? last : index), -1);
  const peakIndex = numbers.length > 0 ? values.indexOf(Math.max(...numbers)) : -1;
  const showsLabel = (index: number) => {
    if (values[index] === null) return false;
    if (index === lastIndex) return true;
    if (!asLine && rows.length <= DATASET_CHART.labelAllMaxPoints) return band >= DATASET_CHART.minLabelSpacing / 1.5;
    // 最高點離最後一點太近時不標，避免兩個數字疊在一起。
    return index === peakIndex && (lastIndex - peakIndex) * band >= DATASET_CHART.minLabelSpacing;
  };

  // 折線遇到沒資料的期別就斷開。
  let linePath = '';
  values.forEach((value, index) => {
    if (value === null) return;
    const continues = index > 0 && values[index - 1] !== null;
    linePath += `${continues ? 'L' : 'M'}${xOf(index)},${yOf(value)}`;
  });

  const activeRow = active === null ? null : rows[active];

  return (
    <div ref={ref} className="overflow-x-auto">
      {frameWidth > 0 && (
        <div className="relative" style={{ width }}>
          <svg width={width} height={height} role="group" aria-label={title} onPointerLeave={() => setActive(null)}>
            {scale.ticks.map((tick) => (
              <g key={tick}>
                <line x1={padding.left} x2={width - padding.right} y1={yOf(tick)} y2={yOf(tick)} stroke={gridColor} />
                <text x={padding.left - 8} y={yOf(tick) + 4} textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">
                  {formatNumber(tick, NUMBER_DIGITS.derived)}
                </text>
              </g>
            ))}
            {active !== null && asLine && (
              <line x1={xOf(active)} x2={xOf(active)} y1={padding.top} y2={height - padding.bottom} stroke="#94a3b8" />
            )}
            {asLine && <path d={linePath} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
            {rows.map((row, index) => (
              <g key={row.key}>
                {row.total !== null && (asLine ? (
                  <circle cx={xOf(index)} cy={yOf(row.total)} r={active === index ? 5 : 4} fill={color} stroke="#fff" strokeWidth={2} />
                ) : (
                  <path
                    d={barPath(xOf(index) - barWidth / 2, barWidth, baseline, yOf(row.total))}
                    fill={color}
                    opacity={active === null || active === index ? 1 : 0.55}
                  />
                ))}
                {row.total !== null && showsLabel(index) && (
                  <text
                    x={xOf(index)}
                    y={yOf(row.total) - 8}
                    textAnchor="middle"
                    className="fill-slate-700 text-[11px] font-medium"
                  >
                    {formatValue(row.total)}
                  </text>
                )}
                {index % labelEvery === 0 && (
                  <text x={xOf(index)} y={height - 8} textAnchor="middle" className="fill-slate-500 text-[11px]">
                    {row.shortLabel}
                  </text>
                )}
                {/* 整格都感應，不必對準柱子或圓點。 */}
                <rect
                  x={padding.left + band * index}
                  y={0}
                  width={band}
                  height={height}
                  fill="transparent"
                  tabIndex={0}
                  role="img"
                  aria-label={`${row.label}：${formatValue(row.total)}`}
                  className="focus:outline-none"
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                />
              </g>
            ))}
          </svg>
          {activeRow && active !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-md"
              style={{
                left: xOf(active),
                // 靠右邊時改往左展開，才不會被切掉。
                transform: `translateX(${active > rows.length / 2 ? 'calc(-100% - 10px)' : '10px'})`,
              }}
            >
              <div className="text-sm font-semibold text-slate-800">{formatValue(activeRow.total)}</div>
              <div className="text-slate-500">
                {activeRow.label}・{activeRow.recordCount > 0 ? `${activeRow.recordCount} 筆資料` : '沒有資料'}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CategoryChart({ rows, title, formatValue }: ChartProps) {
  const shown = rows.slice(0, DATASET_LIMITS.chartMaxCategories);
  const largest = Math.max(0, ...shown.map((row) => Math.abs(row.total ?? 0)));

  return (
    <div className="space-y-2">
      <ul className="space-y-1" aria-label={title}>
        {shown.map((row) => (
          <li
            key={row.key}
            title={`${row.label}：${formatValue(row.total)}（${row.recordCount} 筆資料）`}
            className="flex items-center gap-3 rounded px-1 py-0.5 text-sm hover:bg-slate-50"
          >
            <span className="w-28 shrink-0 truncate text-right text-slate-600">{row.label}</span>
            <span className="flex flex-1 items-center gap-2">
              <span
                className="h-4 rounded-r"
                style={{
                  // 留一段給右邊的數字，最長的長條才不會把數字擠出去。
                  width: `calc((100% - 6rem) * ${largest === 0 ? 0 : Math.abs(row.total ?? 0) / largest})`,
                  // 負數用灰色，不會被看成同方向的量。
                  backgroundColor: (row.total ?? 0) < 0 ? '#94a3b8' : DATASET_CHART.color,
                }}
              />
              <span className="whitespace-nowrap font-medium text-slate-700">{formatValue(row.total)}</span>
            </span>
          </li>
        ))}
      </ul>
      {rows.length > shown.length && (
        <p className="text-xs text-slate-400">圖只畫前 {shown.length} 項，全部 {rows.length} 項在下面的表。</p>
      )}
    </div>
  );
}
