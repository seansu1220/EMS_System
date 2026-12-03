/**
 * 「分隊還有幾件未結案」提醒對話框（v1.46，使用者 2026-12-03 指定）。
 *
 * 同仁送出解鎖申請、救護科電腦處理完之後跳出：告訴他這個分隊還有哪些解鎖後沒結案的案件（列出 TEMSIS）
 * 與這份名單是什麼時候查的（v1.46.1，使用者 2026-12-03 指定）。挑哪些要跳在 `lib/squadReminderLogic`，這裡只負責顯示與關閉。
 */
import { describeSquadOpenCount, type SquadReminder } from '../lib/squadReminderLogic';
import { Button } from './ui';

/** ISO 時間 → 「YYYY/MM/DD HH:mm」（本機時區）；讀不到回傳空字串。 */
function formatQueriedAt(iso: string): string {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function SquadOpenReminderDialog({
  reminders,
  onClose,
}: {
  reminders: SquadReminder[];
  onClose: () => void;
}) {
  if (reminders.length === 0) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="squad-reminder-title"
    >
      <div className="max-h-[85vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h2 id="squad-reminder-title" className="text-lg font-bold text-amber-700">
          提醒：還有案件尚未結案
        </h2>
        {reminders.map((reminder) => (
          <div key={reminder.squad} className="space-y-2">
            <p className="text-sm text-slate-700">
              {formatQueriedAt(reminder.processedAt)
                ? `${formatQueriedAt(reminder.processedAt)} 查詢的結果：` : ''}
              <span className="font-semibold text-amber-700">
                {describeSquadOpenCount(reminder.squad, reminder.openCases.length)}
              </span>
              ，TEMSIS 如下：
            </p>
            <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 font-mono text-sm text-slate-800">
              {reminder.openCases.map((temsis) => <li key={temsis}>{temsis}</li>)}
            </ul>
          </div>
        ))}
        <p className="text-xs text-slate-400">
          名單是救護科電腦處理這次申請時查到的，查詢之後才結案的不會更新，已結案的請忽略。
        </p>
        <div className="flex justify-end">
          <Button onClick={onClose}>我知道了</Button>
        </div>
      </div>
    </div>
  );
}
