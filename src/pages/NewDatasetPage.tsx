/** 新增數據表 `/records/new`：先選範本或貼上 Excel，再確認名稱與欄位。 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useDatasets } from '../hooks/useDatasets';
import { DATASET_LIMITS, DATASET_TEMPLATES } from '../config/datasets';
import { buildPastedRecords, inferFields, parsePastedTable } from '../lib/datasetPaste';
import { suggestLayout } from '../lib/datasetReport';
import { validateFields, visibleFields } from '../lib/datasetValue';
import { addDatasetRecords, createDataset } from '../services/datasetService';
import type { DatasetField, DatasetTemplate, PastedTable } from '../types/dataset';
import { DatasetFieldEditor } from '../components/dataset/DatasetFieldEditor';
import { DatasetInfoFields, type DatasetInfo } from '../components/dataset/DatasetInfoFields';
import { PasteArea } from '../components/dataset/PasteArea';
import { Button, Card, ErrorBanner } from '../components/ui';

/** 還沒存進資料庫，移除欄位就是直接拿掉。 */
const NO_SAVED_FIELDS: ReadonlySet<string> = new Set();

/** 貼上建表時，每一欄當初產生的欄位 ID（之後改名、換種類、換順序都靠它對應）。 */
interface PastedSource {
  table: PastedTable;
  columnFieldIds: string[];
}

export function NewDatasetPage() {
  const { user } = useAuth();
  const { datasets } = useDatasets();
  const navigate = useNavigate();
  const [info, setInfo] = useState<DatasetInfo>({
    name: '',
    group: '',
    description: '',
    layout: 'list',
    pinned: true,
  });
  const [fields, setFields] = useState<DatasetField[] | null>(null);
  const [source, setSource] = useState<PastedSource | null>(null);
  const [text, setText] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pasted = parsePastedTable(text, hasHeader);
  const tooMany = (pasted?.rows.length ?? 0) > DATASET_LIMITS.maxPasteRows;

  function startFromPaste(table: PastedTable) {
    const inferred = inferFields(table);
    setSource({ table, columnFieldIds: inferred.map((field) => field.id) });
    setFields(inferred);
    setInfo({
      ...info,
      layout: suggestLayout(inferred),
      pinned: table.rows.length <= DATASET_LIMITS.homePinMaxRows,
    });
    setError(null);
  }

  function startFromTemplate(template: DatasetTemplate) {
    setSource(null);
    setInfo({ ...info, name: template.defaultName, layout: template.layout, pinned: true });
    setFields(template.fields.map((field) => ({ ...field })));
    setError(null);
  }

  /** 貼上的內容依目前的欄位設定轉成資料。 */
  function buildRecords(currentFields: readonly DatasetField[]) {
    if (!source) return { records: [], invalidCount: 0 };
    const mapping = source.columnFieldIds.map(
      (id) => currentFields.find((field) => field.id === id && field.type !== 'computed') ?? null,
    );
    return buildPastedRecords(source.table.rows, mapping);
  }

  async function handleCreate() {
    if (!user || !fields) return;
    const name = info.name.trim();
    const problem = !name
      ? '請輸入名稱。'
      : datasets.some((dataset) => dataset.name === name)
        ? `已經有一張叫「${name}」的數據表。`
        : validateFields(fields);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const datasetId = await createDataset(
        {
          ...info,
          name,
          group: info.group.trim(),
          description: info.description.trim(),
          fields: fields.map((field) => ({ ...field, name: field.name.trim(), unit: field.unit.trim() })),
        },
        user,
      );
      // 表已經建好，資料寫入失敗時仍到新表，錯誤帶過去顯示。
      const importError = await addDatasetRecords(datasetId, buildRecords(fields).records, user)
        .then(() => null, (failure: Error) => failure.message);
      navigate(`/records/${datasetId}`, { replace: true, state: { error: importError } });
    } catch (createError) {
      setError((createError as Error).message);
      setBusy(false);
    }
  }

  if (fields === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageTitle subtitle="兩種開始方式，選好之後都還可以改欄位。" />
        <Card className="space-y-3">
          <h2 className="text-base font-semibold text-slate-800">已經有 Excel：直接貼上</h2>
          <PasteArea
            text={text}
            hasHeader={hasHeader}
            table={pasted}
            onChange={(nextText, nextHasHeader) => {
              setText(nextText);
              setHasHeader(nextHasHeader);
            }}
          />
          <Button disabled={!pasted || pasted.rows.length === 0 || tooMany} onClick={() => pasted && startFromPaste(pasted)}>
            用這份內容建表
          </Button>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-base font-semibold text-slate-800">從頭開始：選範本</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {DATASET_TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                className="rounded-lg border border-slate-200 p-3 text-left transition-colors hover:border-slate-400 hover:bg-slate-50"
                onClick={() => startFromTemplate(template)}
              >
                <span className="block font-medium text-slate-800">{template.title}</span>
                <span className="mt-1 block text-sm text-slate-600">{template.usage}</span>
                <span className="mt-1 block text-xs text-slate-400">
                  欄位：{template.fields.map((field) => field.name).join('、')}
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  const built = buildRecords(fields);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageTitle subtitle="取個名稱，確認欄位。之後隨時可以再增減。" />
      <Card className="space-y-5">
        <DatasetInfoFields
          info={info}
          groups={[...new Set(datasets.map((dataset) => dataset.group).filter(Boolean))]}
          onChange={(nextInfo) => {
            setError(null);
            setInfo(nextInfo);
          }}
        />
        <div className="space-y-2">
          <h2 className="text-base font-semibold text-slate-800">欄位</h2>
          {source && (
            <p className="text-sm text-slate-600">
              種類是依內容猜的，不對請直接改。建立後會一起加入 {built.records.length} 筆資料。
            </p>
          )}
          <DatasetFieldEditor
            fields={fields}
            savedFieldIds={NO_SAVED_FIELDS}
            onChange={(nextFields) => {
              setError(null);
              setFields(nextFields);
            }}
          />
          {built.invalidCount > 0 && (
            <p className="text-sm text-amber-700">
              有 {built.invalidCount} 格內容不符合欄位種類，會照原文字保留並標成黃色，不列入統計。
            </p>
          )}
        </div>
        <ErrorBanner message={error} />
        <div className="flex gap-2">
          <Button disabled={busy || visibleFields(fields).length === 0} onClick={handleCreate}>
            {busy ? '建立中…' : '建立數據表'}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setFields(null)}>
            回上一步
          </Button>
        </div>
      </Card>
    </div>
  );
}

function PageTitle({ subtitle }: { subtitle: string }) {
  return (
    <div>
      <h1 className="text-xl font-bold text-slate-800">新增數據表</h1>
      <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}
