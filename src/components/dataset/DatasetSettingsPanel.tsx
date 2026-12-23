/** 欄位設定分頁：名稱、分類、說明、欄位；封存；刪除（僅管理員）。 */
import { useState } from 'react';
import { validateFields } from '../../lib/datasetValue';
import { deleteDataset, updateDataset } from '../../services/datasetService';
import type { Dataset, DatasetField } from '../../types/dataset';
import { Button, Card, ErrorBanner } from '../ui';
import { DatasetFieldEditor } from './DatasetFieldEditor';
import { DatasetInfoFields, type DatasetInfo } from './DatasetInfoFields';

interface SettingsDraft {
  info: DatasetInfo;
  fields: DatasetField[];
}

export function DatasetSettingsPanel({
  dataset,
  groups,
  canDelete,
  onDeleted,
}: {
  dataset: Dataset;
  groups: readonly string[];
  canDelete: boolean;
  onDeleted: () => void;
}) {
  /** 還沒存的修改；沒改過為 null，直接顯示資料庫的內容。 */
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const current: SettingsDraft = draft ?? {
    info: {
      name: dataset.name,
      group: dataset.group,
      description: dataset.description,
      layout: dataset.layout,
      pinned: dataset.pinned,
    },
    fields: dataset.fields,
  };
  const edit = (changes: Partial<SettingsDraft>) => {
    setNotice('');
    setError(null);
    setDraft({ ...current, ...changes });
  };

  async function run(action: () => Promise<void>, onSuccess: () => void) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await action();
      onSuccess();
    } catch (actionError) {
      setError((actionError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleSave() {
    const name = current.info.name.trim();
    const problem = name ? validateFields(current.fields) : '請輸入名稱。';
    if (problem) {
      setError(problem);
      return;
    }
    const fields = current.fields.map((field) => ({ ...field, name: field.name.trim(), unit: field.unit.trim() }));
    void run(
      () =>
        updateDataset(dataset.id, {
          ...current.info,
          name,
          group: current.info.group.trim(),
          description: current.info.description.trim(),
          fields,
        }),
      () => {
        setDraft(null);
        setNotice('已儲存。');
      },
    );
  }

  function handleDelete() {
    if (!window.confirm(`確定刪除「${dataset.name}」和裡面所有資料？刪除後無法復原。只是暫時不用的話，請改用「封存」。`)) return;
    void run(() => deleteDataset(dataset.id), onDeleted);
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-5">
        <DatasetInfoFields info={current.info} groups={groups} onChange={(info) => edit({ info })} />
        <div className="space-y-2">
          <h2 className="text-base font-semibold text-slate-800">欄位</h2>
          <p className="text-sm text-slate-500">隨時可以增減、改名、拖曳換順序，已經記的資料不會不見。</p>
          <DatasetFieldEditor
            fields={current.fields}
            savedFieldIds={new Set(dataset.fields.map((field) => field.id))}
            onChange={(fields) => edit({ fields })}
          />
        </div>
        <ErrorBanner message={error} />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || draft === null} onClick={handleSave}>
            儲存設定
          </Button>
          {draft !== null && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
                放棄修改
              </Button>
              <span className="text-sm text-amber-700">有修改還沒儲存</span>
            </>
          )}
          {notice && <span className="text-sm text-green-700">{notice}</span>}
        </div>
      </Card>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {dataset.archived ? '這張表已封存，總覽頁不顯示，資料都還在。' : '不再使用時可以封存：總覽頁不顯示，資料都還在，隨時可以恢復。'}
        </p>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => run(() => updateDataset(dataset.id, { archived: !dataset.archived }), () => undefined)}
          >
            {dataset.archived ? '恢復使用' : '封存'}
          </Button>
          {canDelete && (
            <Button variant="danger" disabled={busy} onClick={handleDelete}>
              刪除整張表
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
