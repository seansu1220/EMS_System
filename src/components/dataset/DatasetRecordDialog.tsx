/** 新增或修改一筆資料的對話框（數據表頁與首頁共用）。 */
import { addDatasetRecords, updateDatasetRecord } from '../../services/datasetService';
import type { AppUser } from '../../types/user';
import type { Dataset, DatasetRecord } from '../../types/dataset';
import { DatasetDialog } from './DatasetDialog';
import { DatasetRecordForm } from './DatasetRecordForm';

const formatDateTime = (iso: string) => (iso ? new Date(iso).toLocaleString('zh-TW', { hour12: false }) : '');

export function DatasetRecordDialog({
  dataset,
  records,
  record,
  user,
  onClose,
}: {
  dataset: Dataset;
  records: readonly DatasetRecord[];
  /** 要修改的資料；新增為 null。 */
  record: DatasetRecord | null;
  user: AppUser;
  onClose: () => void;
}) {
  return (
    <DatasetDialog title={`${dataset.name}：${record ? '修改' : '新增一筆'}`} onClose={onClose}>
      <DatasetRecordForm
        fields={dataset.fields}
        records={records}
        record={record}
        onSubmit={async (values) => {
          if (record === null) {
            await addDatasetRecords(dataset.id, [values], user);
            return;
          }
          await updateDatasetRecord(dataset.id, record.id, values, user);
          onClose();
        }}
        onCancel={onClose}
      />
      {record && (
        <p className="text-xs text-slate-400">
          {record.createdByName} 於 {formatDateTime(record.createdAt)} 新增
          {record.updatedAt !== record.createdAt
            && `，${record.updatedByName} 於 ${formatDateTime(record.updatedAt)} 修改`}
        </p>
      )}
    </DatasetDialog>
  );
}
