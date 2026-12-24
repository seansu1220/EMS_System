/**
 * 標案的讀寫。不依賴 React。
 * 只更新有動到的路徑（例如 `years.2026.expenses.xxx`），兩個人同時記核銷、改日期不會互相蓋掉。
 */
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COLLECTIONS } from '../config/constants';
import type { AppUser } from '../types/user';
import type { Tender, TenderExpense, TenderMilestone, TenderYear, TenderYearDraft } from '../types/tender';

function serviceError(action: string, functionName: string, error: unknown): Error {
  return new Error(`${action}失敗（tenderService.${functionName}）：${(error as Error).message}`);
}

const tenderRef = (tenderId: string) => doc(db, COLLECTIONS.tenders, tenderId);
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
const stamp = (user: AppUser) => ({ updatedAt: serverTimestamp(), updatedByName: user.displayName });

function mapYear(year: string, data: DocumentData): TenderYear {
  const milestones = Object.entries((data.milestones ?? {}) as Record<string, Partial<TenderMilestone> & { sortOrder?: number }>)
    .sort(([, a], [, b]) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map(([id, each]) => ({ id, name: each.name ?? '', date: each.date ?? '' }));
  const expenses = Object.entries((data.expenses ?? {}) as Record<string, Partial<TenderExpense>>)
    .map(([id, each]) => ({
      id,
      date: each.date ?? '',
      amount: each.amount ?? 0,
      note: each.note ?? '',
      createdByName: each.createdByName ?? '',
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    year,
    budget: typeof data.budget === 'number' ? data.budget : null,
    extensionYears: typeof data.extensionYears === 'number' ? data.extensionYears : null,
    milestones,
    expenses,
  };
}

function mapTender(id: string, data: DocumentData): Tender {
  return {
    id,
    name: data.name ?? '',
    note: data.note ?? '',
    archived: data.archived === true,
    years: Object.entries((data.years ?? {}) as Record<string, DocumentData>)
      .map(([year, each]) => mapYear(year, each))
      .sort((a, b) => a.year.localeCompare(b.year)),
    ownerUid: data.ownerUid ?? '',
    updatedAt: data.updatedAt?.toDate?.().toISOString() ?? '',
    updatedByName: data.updatedByName ?? '',
  };
}

/** 日期清單 → 資料庫的對照表；順序另外記，因為對照表沒有順序。 */
const milestoneMap = (milestones: readonly TenderMilestone[]) =>
  Object.fromEntries(milestones
    .filter((milestone) => milestone.name.trim() !== '')
    .map(({ id, name, date }, sortOrder) => [id, { name: name.trim(), date, sortOrder }]));

const yearData = ({ budget, extensionYears, milestones }: TenderYearDraft) =>
  ({ budget, extensionYears, milestones: milestoneMap(milestones) });

const newTenderData = (name: string, note: string, years: readonly TenderYearDraft[], user: AppUser) => ({
  name: name.trim(),
  note: note.trim(),
  archived: false,
  years: Object.fromEntries(years.map((year) => [year.year, { ...yearData(year), expenses: {} }])),
  ownerUid: user.uid,
  createdAt: serverTimestamp(),
  ...stamp(user),
});

/** 訂閱全部標案（依名稱排序）。@returns 取消訂閱函式 */
export function subscribeTenders(onData: (tenders: Tender[]) => void, onError: (error: Error) => void): () => void {
  return onSnapshot(
    collection(db, COLLECTIONS.tenders),
    (snapshot) =>
      onData(
        snapshot.docs
          .map((each) => mapTender(each.id, each.data({ serverTimestamps: 'estimate' })))
          .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true })),
      ),
    (error) => onError(serviceError('讀取標案', 'subscribeTenders', error)),
  );
}

export async function createTender(name: string, note: string, year: TenderYearDraft, user: AppUser): Promise<void> {
  try {
    await addDoc(collection(db, COLLECTIONS.tenders), newTenderData(name, note, [year], user));
  } catch (error) {
    throw serviceError('新增標案', 'createTender', error);
  }
}

/** 儲存名稱、備註與一個年度的內容（可以是新的年度）；那一年已經記的核銷不動。 */
export async function saveTenderYear(
  tenderId: string,
  name: string,
  note: string,
  draft: TenderYearDraft,
  user: AppUser,
): Promise<void> {
  try {
    const yearChanges = Object.fromEntries(
      Object.entries(yearData(draft)).map(([key, value]) => [`years.${draft.year}.${key}`, value]),
    );
    await updateDoc(tenderRef(tenderId), { name: name.trim(), note: note.trim(), ...yearChanges, ...stamp(user) });
  } catch (error) {
    throw serviceError('儲存標案', 'saveTenderYear', error);
  }
}

/** 記一筆核銷。 */
export async function addTenderExpense(
  tenderId: string,
  year: string,
  expense: Pick<TenderExpense, 'date' | 'amount' | 'note'>,
  user: AppUser,
): Promise<void> {
  try {
    await updateDoc(tenderRef(tenderId), {
      [`years.${year}.expenses.${newId()}`]: { ...expense, createdByName: user.displayName },
      ...stamp(user),
    });
  } catch (error) {
    throw serviceError('記錄核銷', 'addTenderExpense', error);
  }
}

export async function deleteTenderExpense(tenderId: string, year: string, expenseId: string, user: AppUser): Promise<void> {
  try {
    await updateDoc(tenderRef(tenderId), { [`years.${year}.expenses.${expenseId}`]: deleteField(), ...stamp(user) });
  } catch (error) {
    throw serviceError('刪除核銷', 'deleteTenderExpense', error);
  }
}

export async function setTenderArchived(tenderId: string, archived: boolean, user: AppUser): Promise<void> {
  try {
    await updateDoc(tenderRef(tenderId), { archived, ...stamp(user) });
  } catch (error) {
    throw serviceError(archived ? '封存標案' : '恢復標案', 'setTenderArchived', error);
  }
}

/** 刪除整個標案（僅管理員）。 */
export async function deleteTender(tenderId: string): Promise<void> {
  try {
    await deleteDoc(tenderRef(tenderId));
  } catch (error) {
    throw serviceError('刪除標案', 'deleteTender', error);
  }
}

/** 舊的標案清單轉成標案，並把原本那張表封存（資料都還在）。同一批寫入，不會只做一半。 */
export async function importLegacyTenders(
  datasetId: string,
  tenders: readonly { name: string; note: string; years: TenderYearDraft[] }[],
  user: AppUser,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const { name, note, years } of tenders) {
      batch.set(doc(collection(db, COLLECTIONS.tenders)), newTenderData(name, note, years, user));
    }
    batch.update(doc(db, COLLECTIONS.datasets, datasetId), { archived: true, updatedAt: serverTimestamp() });
    await batch.commit();
  } catch (error) {
    throw serviceError('轉成標案卡片', 'importLegacyTenders', error);
  }
}
