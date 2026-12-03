/**
 * 「分隊還有幾件未結案」提醒對話框（v1.46，使用者 2026-12-03 指定）。
 *
 * 同仁送出解鎖申請、救護科電腦處理完之後跳出：告訴他這個分隊還有哪些解鎖後沒結案的案件（列出 TEMSIS）
 * 與結案期限。挑哪些要跳在 `lib/squadReminderLogic`，這裡只負責顯示與關閉。
 */
import { UNLOCK_CLOSE_DEADLINE_TEXT } from '../config/constants';
import { describeSquadOpenCount, type SquadReminder } from '../lib/squadReminderLogic';
import { Button } from './ui';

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
              {describeSquadOpenCount(reminder.squad, reminder.openCases.length)}：
            </p>
            <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 font-mono text-sm text-slate-800">
              {reminder.openCases.map((temsis) => <li key={temsis}>{temsis}</li>)}
            </ul>
          </div>
        ))}
        <p className="text-sm font-medium text-red-700">{UNLOCK_CLOSE_DEADLINE_TEXT}</p>
        <p className="text-xs text-slate-400">
          名單是救護科電腦處理這次申請時查到的；剛結案的可能還沒更新，已結案的請忽略。
        </p>
        <div className="flex justify-end">
          <Button onClick={onClose}>我知道了</Button>
        </div>
      </div>
    </div>
  );
}
