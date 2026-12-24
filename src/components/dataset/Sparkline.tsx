/** 表格裡的小走勢線：只看形狀，最後一點標出來；數字點項目名稱看。 */
import { DATASET_CHART } from '../../config/datasets';
import type { SeriesPoint } from '../../types/dataset';

const WIDTH = 180;
const HEIGHT = 40;
const MARGIN = 5;

export function Sparkline({ series, label }: { series: readonly SeriesPoint[]; label: string }) {
  const numbers = series.map((point) => point.value).filter((value): value is number => value !== null);
  if (numbers.length < 2) return <span className="text-xs text-slate-400">至少要兩期才有走勢</span>;
  const low = Math.min(...numbers);
  const high = Math.max(...numbers);
  const xOf = (index: number) => MARGIN + (index / (series.length - 1)) * (WIDTH - MARGIN * 2);
  // 每期都一樣時畫在中間。
  const yOf = (value: number) =>
    (high === low ? HEIGHT / 2 : HEIGHT - MARGIN - ((value - low) / (high - low)) * (HEIGHT - MARGIN * 2));
  const lastIndex = series.reduce((found, point, index) => (point.value === null ? found : index), -1);
  // 沒記的月份斷開；只有孤立一點的地方畫成點，不會消失。
  let path = '';
  series.forEach(({ value }, index) => {
    if (value === null) return;
    path += `${index > 0 && series[index - 1].value !== null ? 'L' : 'M'}${xOf(index)},${yOf(value)}`;
  });
  const isolated = series.flatMap(({ value }, index) =>
    (value !== null && (series[index - 1]?.value ?? null) === null && (series[index + 1]?.value ?? null) === null ? [index] : []));
  return (
    <svg width={WIDTH} height={HEIGHT} role="img" aria-label={label} className="block">
      <path d={path} fill="none" stroke={DATASET_CHART.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {[...new Set([...isolated, lastIndex])].map((index) => (
        <circle key={index} cx={xOf(index)} cy={yOf(series[index].value as number)} r={index === lastIndex ? 4 : 2.5} fill={DATASET_CHART.color} stroke="#fff" strokeWidth={index === lastIndex ? 1.5 : 0} />
      ))}
    </svg>
  );
}
