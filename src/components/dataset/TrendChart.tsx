/**
 * 逐月走勢圖：今年實線、去年同期虛線，有設目標時加一條目標線。
 * 樣式全部寫在 SVG 屬性上（不靠網頁的 CSS），這樣複製成圖片貼進簡報才會長一樣。
 */
import { useState, type RefObject } from 'react';
import { DATASET_CHART, NUMBER_DIGITS } from '../../config/datasets';
import { chartScale } from '../../lib/datasetStats';
import { formatNumber } from '../../lib/datasetValue';
import type { SeriesPoint } from '../../types/dataset';

const WIDTH = 760;
const HEIGHT = 300;
const PADDING = { top: 58, right: 24, bottom: 30, left: 56 };
const FONT = '"Noto Sans TC","Microsoft JhengHei",sans-serif';

export function TrendChart({
  svgRef,
  title,
  series,
  target,
  formatValue,
}: {
  svgRef: RefObject<SVGSVGElement | null>;
  title: string;
  series: readonly SeriesPoint[];
  /** 每一期的目標；沒有為 null。 */
  target: { value: number; label: string } | null;
  formatValue: (value: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const { color, lastYearColor, targetColor, gridColor, minLabelSpacing } = DATASET_CHART;
  const hasLastYear = series.some((point) => point.lastYear !== null);
  const numbers = series.flatMap((point) => [point.value, point.lastYear]).filter((value): value is number => value !== null);
  const scale = chartScale(target ? [...numbers, target.value] : numbers, true);
  const band = (WIDTH - PADDING.left - PADDING.right) / Math.max(1, series.length);
  const xOf = (index: number) => PADDING.left + band * (index + 0.5);
  const yOf = (value: number) =>
    PADDING.top + ((scale.max - value) / (scale.max - scale.min)) * (HEIGHT - PADDING.top - PADDING.bottom);
  const labelEvery = Math.max(1, Math.ceil(minLabelSpacing / band));
  const pathOf = (pick: (point: SeriesPoint) => number | null) =>
    series.reduce((path, point, index) => {
      const value = pick(point);
      if (value === null) return path;
      const continues = index > 0 && pick(series[index - 1]) !== null;
      return `${path}${continues ? 'L' : 'M'}${xOf(index)},${yOf(value)}`;
    }, '');
  const point = active === null ? null : series[active];
  const legend = [
    { label: '這段期間', color, dash: undefined },
    ...(hasLastYear ? [{ label: '去年同期', color: lastYearColor, dash: '6 4' }] : []),
    ...(target ? [{ label: target.label, color: targetColor, dash: '2 4' }] : []),
  ];

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width={WIDTH}
        height={HEIGHT}
        style={{ maxWidth: '100%', height: 'auto' }}
        role="img"
        aria-label={`${title}走勢圖`}
        fontFamily={FONT}
        fontSize={12}
        onPointerLeave={() => setActive(null)}
      >
        <rect width={WIDTH} height={HEIGHT} fill="#ffffff" />
        <text x={8} y={18} fontSize={15} fontWeight={600} fill="#1e293b">{title}</text>
        {legend.map((item, index) => (
          <g key={item.label} transform={`translate(${8 + index * 110}, 36)`}>
            <line x1={0} x2={24} y1={0} y2={0} stroke={item.color} strokeWidth={2} strokeDasharray={item.dash} />
            <text x={30} y={4} fill="#475569">{item.label}</text>
          </g>
        ))}
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={yOf(tick)} y2={yOf(tick)} stroke={gridColor} />
            <text x={PADDING.left - 8} y={yOf(tick) + 4} textAnchor="end" fill="#64748b">{formatNumber(tick, NUMBER_DIGITS.derived)}</text>
          </g>
        ))}
        {active !== null && <line x1={xOf(active)} x2={xOf(active)} y1={PADDING.top} y2={HEIGHT - PADDING.bottom} stroke="#94a3b8" />}
        {target && (
          <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={yOf(target.value)} y2={yOf(target.value)} stroke={targetColor} strokeWidth={2} strokeDasharray="2 4" />
        )}
        {hasLastYear && <path d={pathOf((each) => each.lastYear)} fill="none" stroke={lastYearColor} strokeWidth={2} strokeDasharray="6 4" />}
        <path d={pathOf((each) => each.value)} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
        {series.map((each, index) => (
          <g key={each.key}>
            {each.lastYear !== null && <circle cx={xOf(index)} cy={yOf(each.lastYear)} r={3} fill="#ffffff" stroke={lastYearColor} strokeWidth={1.5} />}
            {each.value !== null && (
              <>
                <circle cx={xOf(index)} cy={yOf(each.value)} r={4.5} fill={color} stroke="#ffffff" strokeWidth={2} />
                {band >= minLabelSpacing / 1.5 && (
                  <text x={xOf(index)} y={yOf(each.value) - 10} textAnchor="middle" fontWeight={600} fill="#1e293b">{formatValue(each.value)}</text>
                )}
              </>
            )}
            {index % labelEvery === 0 && (
              <text x={xOf(index)} y={HEIGHT - 10} textAnchor="middle" fill="#64748b">{each.label}</text>
            )}
            <rect x={PADDING.left + band * index} y={PADDING.top} width={band} height={HEIGHT - PADDING.top} fill="transparent" onPointerEnter={() => setActive(index)} />
          </g>
        ))}
      </svg>
      {point && active !== null && (
        <div
          className="pointer-events-none absolute top-10 z-10 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 shadow-md"
          style={{
            left: `${(xOf(active) / WIDTH) * 100}%`,
            transform: `translateX(${active > series.length / 2 ? 'calc(-100% - 10px)' : '10px'})`,
          }}
        >
          <div className="text-sm font-semibold text-slate-800">
            {point.label}：{point.value === null ? '沒有資料' : formatValue(point.value)}
          </div>
          {hasLastYear && <div>去年同期：{point.lastYear === null ? '沒有資料' : formatValue(point.lastYear)}</div>}
        </div>
      )}
    </div>
  );
}
