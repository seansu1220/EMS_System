/** 總表的月／季／年／整段切換鈕。 */
import { REPORT_UNITS } from '../../config/datasets';
import type { ReportUnit } from '../../types/dataset';

export function ReportUnitTabs({ unit, onChange }: { unit: ReportUnit; onChange: (unit: ReportUnit) => void }) {
  return (
    <div role="group" aria-label="每一欄的長度" className="flex rounded-lg border border-slate-300 bg-white p-0.5">
      {REPORT_UNITS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={unit === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            unit === option.value ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
