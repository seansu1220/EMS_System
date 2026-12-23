/** 新增或修改一筆資料的表單，欄位依數據表的設定自動產生。 */
import { useState, type FormEvent } from 'react';
import { cellToInputText, fieldTitle, isTimeField, parseCellText, primaryTimeField, visibleFields } from '../../lib/datasetValue';
import { choicesOf } from '../../lib/datasetStats';
import type { DatasetField, DatasetRecord, RecordValues } from '../../types/dataset';
import { Button, ErrorBanner, FieldLabel } from '../ui';
import { DatasetValueInput } from './DatasetValueInput';

type Drafts = Record<string, string>;

/** 今天的 `YYYY-MM-DD`（本機時區）。 */
function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function initialDrafts(fields: readonly DatasetField[], record: DatasetRecord | null): Drafts {
  // 只有主要時間欄位帶入現在；標案的開始日、結束日這類欄位要自己填。
  const timeFieldId = primaryTimeField(fields)?.id;
  const nowLength = { year: 4, month: 7, date: 10 } as Record<string, number>;
  return Object.fromEntries(
    fields.map((field) => {
      if (record) return [field.id, cellToInputText(field, record.values)];
      return [field.id, field.id === timeFieldId ? todayKey().slice(0, nowLength[field.type]) : ''];
    }),
  );
}

export function DatasetRecordForm({
  fields,
  records,
  record,
  onSubmit,
  onCancel,
}: {
  fields: readonly DatasetField[];
  records: readonly DatasetRecord[];
  /** 要修改的資料；新增為 null。 */
  record: DatasetRecord | null;
  onSubmit: (values: RecordValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const inputs = visibleFields(fields).filter((field) => field.type !== 'computed');
  const [original] = useState<Drafts>(() => initialDrafts(inputs, record));
  const [drafts, setDrafts] = useState<Drafts>(original);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  /** 讀出表單內容；有看不懂的就回傳說明文字。沒動過的欄位保留原值，不重新解讀。 */
  function collectValues(): RecordValues | string {
    const values: RecordValues = { ...record?.values };
    for (const field of inputs) {
      const draft = drafts[field.id] ?? '';
      if (record && draft === (original[field.id] ?? '')) continue;
      const { value, invalid } = parseCellText(field, draft);
      if (invalid) return `「${field.name}」看不懂「${draft}」，請重新填寫。`;
      values[field.id] = value;
    }
    const hasContent = inputs.some((field) => !isTimeField(field) && (values[field.id] ?? null) !== null);
    const onlyTimeFields = inputs.every(isTimeField);
    return hasContent || onlyTimeFields ? values : '除了時間，至少要填一個欄位。';
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const values = collectValues();
    setNotice('');
    if (typeof values === 'string') {
      setError(values);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(values);
      if (record === null) {
        // 時間與選項留著，連續輸入同一個月不同分隊時不必重選。
        setDrafts((previous) =>
          Object.fromEntries(
            inputs.map((field) => [
              field.id,
              field.id === primaryTimeField(inputs)?.id || field.type === 'select' ? previous[field.id] ?? '' : '',
            ]),
          ));
        setNotice('已新增，可以繼續輸入下一筆。');
      }
    } catch (submitError) {
      setError((submitError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {inputs.map((field) => {
          const inputId = `record-${record?.id ?? 'new'}-${field.id}`;
          const draft = drafts[field.id] ?? '';
          const unreadable = record !== null && draft !== '' && draft === original[field.id]
            && parseCellText(field, draft).invalid;
          return (
            <div key={field.id}>
              <FieldLabel htmlFor={inputId}>{fieldTitle(field)}</FieldLabel>
              <DatasetValueInput
                id={inputId}
                field={field}
                value={draft}
                choices={field.type === 'select' ? choicesOf(field, records) : []}
                onChange={(value) => {
                  setError(null);
                  setNotice('');
                  setDrafts((previous) => ({ ...previous, [field.id]: value }));
                }}
              />
              {unreadable && (
                <p className="mt-1 text-xs text-amber-700">原本填的是「{draft}」，不改就會照原樣保留。</p>
              )}
            </div>
          );
        })}
      </div>
      <ErrorBanner message={error} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? '儲存中…' : record ? '儲存' : '新增這一筆'}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            取消
          </Button>
        )}
        {notice && <span className="text-sm text-green-700">{notice}</span>}
      </div>
    </form>
  );
}
