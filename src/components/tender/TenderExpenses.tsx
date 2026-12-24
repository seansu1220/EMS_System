/** 某一年度的核銷：記一筆、看明細、刪除記錯的。 */
import { useState } from 'react';
import { formatPeriod, parseNumberText } from '../../lib/datasetValue';
import { formatMoney } from '../../lib/tenderLogic';
import { addTenderExpense, deleteTenderExpense } from '../../services/tenderService';
import type { TenderExpense, TenderYear } from '../../types/tender';
import type { AppUser } from '../../types/user';
import { Button, ErrorBanner, INPUT_BASE_CLASS } from '../ui';

export function TenderExpenses({
  tenderId,
  year,
  today,
  user,
}: {
  tenderId: string;
  year: TenderYear;
  today: string;
  user: AppUser;
}) {
  // 補記以前年度時，日期先帶那一年的最後一天，不會誤記成今天。
  const [date, setDate] = useState(year.year < today.slice(0, 4) ? `${year.year}-12-31` : today);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleAdd() {
    const amount = parseNumberText(amountText, '元');
    if (amount === null || amount === 0) {
      setError('請輸入核銷金額，例如 35000。');
      return;
    }
    if (!date) {
      setError('請選核銷日期。');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addTenderExpense(tenderId, year.year, { date, amount, note: note.trim() }, user);
      setAmountText('');
      setNote('');
    } catch (addError) {
      setError((addError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(expense: TenderExpense) {
    if (!window.confirm(`確定刪除 ${formatPeriod(expense.date)} 的核銷 ${formatMoney(expense.amount)}？`)) return;
    setError(null);
    try {
      await deleteTenderExpense(tenderId, year.year, expense.id, user);
    } catch (deleteError) {
      setError((deleteError as Error).message);
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void handleAdd();
        }}
      >
        <input
          type="date"
          aria-label="核銷日期"
          className={INPUT_BASE_CLASS}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label="核銷金額"
          placeholder="金額（元）"
          className={`${INPUT_BASE_CLASS} w-36`}
          value={amountText}
          onChange={(event) => setAmountText(event.target.value)}
        />
        <input
          type="text"
          aria-label="核銷說明"
          placeholder="說明（可不填），例如：第 1 批"
          className={`${INPUT_BASE_CLASS} min-w-40 flex-1`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <Button type="submit" disabled={busy}>記一筆</Button>
      </form>
      <ErrorBanner message={error} />
      {year.expenses.length === 0 ? (
        <p className="text-sm text-slate-500">{formatPeriod(year.year)}還沒有核銷紀錄。</p>
      ) : (
        <table className="w-full text-sm text-slate-700">
          <tbody className="divide-y divide-slate-200">
            {[...year.expenses].reverse().map((expense) => (
              <tr key={expense.id}>
                <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{formatPeriod(expense.date)}</td>
                <td className="whitespace-nowrap py-1.5 pr-3 text-right font-medium tabular-nums">{formatMoney(expense.amount)}</td>
                <td className="w-full py-1.5 pr-3" title={`${expense.createdByName} 記錄`}>{expense.note}</td>
                <td className="py-1.5 text-right">
                  <button
                    type="button"
                    className="whitespace-nowrap rounded px-1 text-slate-500 hover:text-red-600"
                    onClick={() => handleDelete(expense)}
                  >
                    刪除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
