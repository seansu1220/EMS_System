/**
 * 數據紀錄的讀寫：數據表的查詢、建立、修改、刪除，以及底下每一筆資料。不依賴 React。
 * 權限由 Firestore Security Rules 強制：業務人員共用，刪除僅管理員。
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COLLECTIONS } from '../config/constants';
import { DATASET_LIMITS } from '../config/datasets';
import type { AppUser } from '../types/user';
import type { Dataset, DatasetDraft, DatasetField, DatasetRecord, RecordValues, StatsConfig } from '../types/dataset';

/** Firestore Timestamp / 字串 → ISO 字串。 */
function toIso(value: unknown): string {
  if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : '';
}

/** 統一的錯誤訊息：做什麼失敗、在哪個函式、原因。 */
function serviceError(action: string, functionName: string, error: unknown): Error {
  return new Error(`${action}失敗（datasetService.${functionName}）：${(error as Error).message}`);
}

function mapFields(raw: unknown): DatasetField[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<DatasetField>[]).map((field) => ({
    id: field.id ?? '',
    name: field.name ?? '',
    type: field.type ?? 'text',
    unit: field.unit ?? '',
    options: field.options ?? [],
    formula: field.formula ?? null,
    hidden: field.hidden ?? false,
  }));
}

function mapDataset(id: string, data: DocumentData): Dataset {
  return {
    id,
    name: data.name ?? '',
    group: data.group ?? '',
    description: data.description ?? '',
    fields: mapFields(data.fields),
    archived: data.archived === true,
    defaultStats: (data.defaultStats as StatsConfig | null | undefined) ?? null,
    ownerUid: data.ownerUid ?? '',
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    lastRecordAt: toIso(data.lastRecordAt),
    lastRecordByName: data.lastRecordByName ?? '',
  };
}

function mapRecord(snapshot: DocumentSnapshot<DocumentData>): DatasetRecord {
  // 剛送出、伺服器還沒回時間的那一瞬間先用本機估計值，排序才不會跳動。
  const data = snapshot.data({ serverTimestamps: 'estimate' }) ?? {};
  return {
    id: snapshot.id,
    values: (data.values as RecordValues | undefined) ?? {},
    rowOrder: typeof data.rowOrder === 'number' ? data.rowOrder : 0,
    createdBy: data.createdBy ?? '',
    createdByName: data.createdByName ?? '',
    createdAt: toIso(data.createdAt),
    updatedByName: data.updatedByName ?? '',
    updatedAt: toIso(data.updatedAt),
  };
}

const datasetRef = (datasetId: string) => doc(db, COLLECTIONS.datasets, datasetId);
const recordsRef = (datasetId: string) =>
  collection(db, COLLECTIONS.datasets, datasetId, COLLECTIONS.datasetRecords);

/** 資料有異動時，數據表上順便記最後更新的時間與人（總覽頁不必讀每一筆就能顯示）。 */
const recordTouch = (user: AppUser) => ({ lastRecordAt: serverTimestamp(), lastRecordByName: user.displayName });

/** 訂閱全部數據表（依名稱排序）。@returns 取消訂閱函式 */
export function subscribeDatasets(
  onData: (datasets: Dataset[]) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, COLLECTIONS.datasets),
    (snapshot) =>
      onData(
        snapshot.docs
          .map((each) => mapDataset(each.id, each.data()))
          .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true })),
      ),
    (error) => onError(serviceError('讀取數據表', 'subscribeDatasets', error)),
  );
}

/** 訂閱單一數據表；不存在時回傳 null。@returns 取消訂閱函式 */
export function subscribeDataset(
  datasetId: string,
  onData: (dataset: Dataset | null) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    datasetRef(datasetId),
    (snapshot) => onData(snapshot.exists() ? mapDataset(snapshot.id, snapshot.data()) : null),
    (error) => onError(serviceError('讀取數據表', 'subscribeDataset', error)),
  );
}

/**
 * 訂閱一張表的資料，最新的優先，最多 `maxLoadedRecords` 筆。
 * @param onData 第二個參數為是否還有更舊的沒載入
 * @returns 取消訂閱函式
 */
export function subscribeDatasetRecords(
  datasetId: string,
  onData: (records: DatasetRecord[], truncated: boolean) => void,
  onError: (error: Error) => void,
): () => void {
  const { maxLoadedRecords } = DATASET_LIMITS;
  return onSnapshot(
    // 多要一筆，才分得出「剛好這麼多」與「還有更多」。
    query(recordsRef(datasetId), orderBy('createdAt', 'desc'), limit(maxLoadedRecords + 1)),
    (snapshot) =>
      onData(snapshot.docs.slice(0, maxLoadedRecords).map(mapRecord), snapshot.size > maxLoadedRecords),
    (error) => onError(serviceError('讀取資料', 'subscribeDatasetRecords', error)),
  );
}

/** 建立數據表。@returns 新文件 ID */
export async function createDataset(draft: DatasetDraft, user: AppUser): Promise<string> {
  try {
    const created = await addDoc(collection(db, COLLECTIONS.datasets), {
      ...draft,
      archived: false,
      defaultStats: null,
      ownerUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastRecordAt: null,
      lastRecordByName: '',
    });
    return created.id;
  } catch (error) {
    throw serviceError('建立數據表', 'createDataset', error);
  }
}

/** 修改數據表本身（名稱、分類、說明、欄位、封存、預設統計）。 */
export async function updateDataset(
  datasetId: string,
  changes: Partial<DatasetDraft & Pick<Dataset, 'archived' | 'defaultStats'>>,
): Promise<void> {
  try {
    await updateDoc(datasetRef(datasetId), { ...changes, updatedAt: serverTimestamp() });
  } catch (error) {
    throw serviceError('儲存數據表', 'updateDataset', error);
  }
}

/** 刪除數據表與底下所有資料（僅管理員）。先刪資料再刪表，中途失敗時表還在、可以再刪一次。 */
export async function deleteDataset(datasetId: string): Promise<void> {
  try {
    const snapshot = await getDocs(recordsRef(datasetId));
    for (let start = 0; start < snapshot.docs.length; start += DATASET_LIMITS.writeBatchSize) {
      const batch = writeBatch(db);
      snapshot.docs.slice(start, start + DATASET_LIMITS.writeBatchSize).forEach((each) => batch.delete(each.ref));
      await batch.commit();
    }
    await deleteDoc(datasetRef(datasetId));
  } catch (error) {
    throw serviceError('刪除數據表', 'deleteDataset', error);
  }
}

/** 新增資料（一筆或多筆）。分批寫入，中途失敗時訊息會說明已經寫進幾筆。 */
export async function addDatasetRecords(
  datasetId: string,
  valuesList: readonly RecordValues[],
  user: AppUser,
): Promise<void> {
  let written = 0;
  try {
    while (written < valuesList.length) {
      const chunk = valuesList.slice(written, written + DATASET_LIMITS.writeBatchSize);
      const batch = writeBatch(db);
      chunk.forEach((values, index) => {
        batch.set(doc(recordsRef(datasetId)), {
          values,
          rowOrder: written + index,
          createdBy: user.uid,
          createdByName: user.displayName,
          createdAt: serverTimestamp(),
          updatedByName: user.displayName,
          updatedAt: serverTimestamp(),
        });
      });
      batch.update(datasetRef(datasetId), recordTouch(user));
      await batch.commit();
      written += chunk.length;
    }
  } catch (error) {
    const progress = written > 0 ? `（${valuesList.length} 筆中已寫入 ${written} 筆）` : '';
    throw serviceError(`新增資料${progress}`, 'addDatasetRecords', error);
  }
}

/** 修改一筆資料；values 為整份內容（含已移除欄位原本的值）。 */
export async function updateDatasetRecord(
  datasetId: string,
  recordId: string,
  values: RecordValues,
  user: AppUser,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(recordsRef(datasetId), recordId), {
      values,
      updatedByName: user.displayName,
      updatedAt: serverTimestamp(),
    });
    batch.update(datasetRef(datasetId), recordTouch(user));
    await batch.commit();
  } catch (error) {
    throw serviceError('修改資料', 'updateDatasetRecord', error);
  }
}

/** 刪除選取的資料（僅管理員）。 */
export async function deleteDatasetRecords(datasetId: string, recordIds: readonly string[]): Promise<void> {
  try {
    for (let start = 0; start < recordIds.length; start += DATASET_LIMITS.writeBatchSize) {
      const batch = writeBatch(db);
      recordIds
        .slice(start, start + DATASET_LIMITS.writeBatchSize)
        .forEach((recordId) => batch.delete(doc(recordsRef(datasetId), recordId)));
      await batch.commit();
    }
  } catch (error) {
    throw serviceError('刪除資料', 'deleteDatasetRecords', error);
  }
}
