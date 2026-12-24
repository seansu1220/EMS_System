/**
 * 欄位設定編輯器：增減、改名、換種類、單位、選項、自動計算、拖曳排序。
 * 只改傳進來的草稿，存檔由使用的頁面負責（建表與欄位設定共用）。
 */
import { useState, type ReactNode } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { COMPUTED_OPERATIONS, FIELD_TYPE_OPTIONS, PERCENT_UNIT, STATS_AGGREGATIONS } from '../../config/datasets';
import { changeFieldType, createField, parseNumberText } from '../../lib/datasetValue';
import type { ComputedFormula, ComputedOperation, DatasetField, DatasetFieldType, StatsAggregation, TargetDirection } from '../../types/dataset';
import { Button, INPUT_BASE_CLASS } from '../ui';

export function DatasetFieldEditor({
  fields,
  savedFieldIds,
  onChange,
}: {
  fields: readonly DatasetField[];
  /** 已經存進資料庫的欄位 ID：移除時只隱藏、資料留著；其餘直接拿掉。 */
  savedFieldIds: ReadonlySet<string>;
  onChange: (fields: DatasetField[]) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const shown = fields.filter((field) => !field.hidden);
  const removed = fields.filter((field) => field.hidden);

  const replaceField = (next: DatasetField) =>
    onChange(fields.map((field) => (field.id === next.id ? next : field)));

  function removeField(target: DatasetField) {
    if (savedFieldIds.has(target.id)) replaceField({ ...target, hidden: true });
    else onChange(fields.filter((field) => field.id !== target.id));
  }

  /** 恢復的欄位放到最後面，使用者才看得到它回來了。 */
  const restoreField = (target: DatasetField) =>
    onChange([...fields.filter((field) => field.id !== target.id), { ...target, hidden: false }]);

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = shown.findIndex((field) => field.id === active.id);
    const to = shown.findIndex((field) => field.id === over.id);
    if (from === -1 || to === -1) return;
    onChange([...arrayMove(shown, from, to), ...removed]);
  }

  return (
    <div className="space-y-3">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={shown.map((field) => field.id)} strategy={verticalListSortingStrategy}>
          <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {shown.map((field) => (
              <FieldRow
                key={field.id}
                field={field}
                numberFields={fields.filter((each) => each.type === 'number' && !each.hidden)}
                onChange={replaceField}
                onRemove={() => removeField(field)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <Button type="button" variant="secondary" onClick={() => onChange([...shown, createField(), ...removed])}>
        ＋ 新增欄位
      </Button>
      {removed.length > 0 && (
        <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          <p className="mb-2">已移除的欄位（資料還在，隨時可以恢復）：</p>
          <div className="flex flex-wrap gap-2">
            {removed.map((field) => (
              <button
                key={field.id}
                type="button"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 hover:bg-slate-100"
                onClick={() => restoreField(field)}
              >
                {field.name}　恢復
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function FieldRow({
  field,
  numberFields,
  onChange,
  onRemove,
}: {
  field: DatasetField;
  numberFields: readonly DatasetField[];
  onChange: (field: DatasetField) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id });
  const typeHint = FIELD_TYPE_OPTIONS.find((option) => option.value === field.type)?.hint;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`space-y-2 bg-white p-3 ${isDragging ? 'relative z-10 shadow-lg' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label={`拖曳排序：${field.name}`}
          className="cursor-grab touch-none px-1 text-slate-400"
          {...attributes}
          {...listeners}
        >
          ⠿
        </button>
        <input
          type="text"
          aria-label="欄位名稱"
          placeholder="欄位名稱"
          className={`${INPUT_BASE_CLASS} min-w-32 flex-1`}
          value={field.name}
          onChange={(event) => onChange({ ...field, name: event.target.value })}
        />
        <select
          aria-label="欄位種類"
          className={INPUT_BASE_CLASS}
          value={field.type}
          onChange={(event) => onChange(changeFieldType(field, event.target.value as DatasetFieldType))}
        >
          {FIELD_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {(field.type === 'number' || (field.type === 'computed' && field.formula?.operation !== 'percent')) && (
          <input
            type="text"
            aria-label="單位"
            placeholder="單位"
            className={`${INPUT_BASE_CLASS} w-20`}
            value={field.unit}
            onChange={(event) => {
              const unit = event.target.value;
              // 百分比加總沒有意義，改成平均；其他單位維持使用者選的。
              const aggregation = unit === PERCENT_UNIT && field.aggregation === 'sum' ? 'average' : field.aggregation;
              onChange({ ...field, unit, aggregation });
            }}
          />
        )}
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-sm text-red-500 hover:bg-red-50"
          onClick={onRemove}
        >
          移除
        </button>
      </div>
      <div className="pl-8">
        {field.type === 'select' && (
          <OptionsEditor options={field.options} onChange={(options) => onChange({ ...field, options })} />
        )}
        {field.type === 'computed' && field.formula && (
          <FormulaEditor
            formula={field.formula}
            numberFields={numberFields}
            onChange={(formula) =>
              onChange({
                ...field,
                formula,
                unit: formula.operation === 'percent' ? PERCENT_UNIT : field.unit === PERCENT_UNIT ? '' : field.unit,
              })}
          />
        )}
        {field.type === 'number' && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            看季、年時，各月數字
            <select
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
              value={field.aggregation}
              onChange={(event) => onChange({ ...field, aggregation: event.target.value as StatsAggregation })}
            >
              {STATS_AGGREGATIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {(field.type === 'number' || field.type === 'computed') && <TargetEditor field={field} onChange={onChange} />}
        {field.type !== 'select' && field.type !== 'computed' && field.type !== 'number' && (
          <p className="text-xs text-slate-400">{typeHint}</p>
        )}
      </div>
    </li>
  );
}

/** 目標值：沒有、至少、最多。 */
function TargetEditor({ field, onChange }: { field: DatasetField; onChange: (field: DatasetField) => void }) {
  const [text, setText] = useState(field.target === null ? '' : String(field.target));
  const [enabled, setEnabled] = useState(field.target !== null);
  const isMonthly = field.type === 'number' && field.aggregation === 'sum';
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
      {isMonthly ? '每月目標' : '目標'}
      <select
        aria-label="目標方向"
        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
        value={enabled ? field.targetDirection : ''}
        onChange={(event) => {
          const direction = event.target.value as TargetDirection | '';
          setEnabled(direction !== '');
          if (direction === '') {
            setText('');
            onChange({ ...field, target: null });
          } else onChange({ ...field, targetDirection: direction });
        }}
      >
        <option value="">沒有</option>
        <option value="atLeast">至少</option>
        <option value="atMost">最多</option>
      </select>
      {enabled && (
        <input
          type="text"
          inputMode="decimal"
          aria-label="目標值"
          className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            onChange({ ...field, target: parseNumberText(event.target.value, field.unit) });
          }}
        />
      )}
      {enabled && field.unit}
      {enabled && text.trim() !== '' && field.target === null && <span className="text-red-600">請填數字</span>}
    </div>
  );
}

function FormulaEditor({
  formula,
  numberFields,
  onChange,
}: {
  formula: ComputedFormula;
  numberFields: readonly DatasetField[];
  onChange: (formula: ComputedFormula) => void;
}) {
  const sourceSelect = (label: string, value: string, onPick: (id: string) => void): ReactNode => (
    <select
      aria-label={label}
      className={INPUT_BASE_CLASS}
      value={numberFields.some((field) => field.id === value) ? value : ''}
      onChange={(event) => onPick(event.target.value)}
    >
      <option value="">選擇數字欄位</option>
      {numberFields.map((field) => (
        <option key={field.id} value={field.id}>
          {field.name || '（未命名）'}
        </option>
      ))}
    </select>
  );
  const symbol = COMPUTED_OPERATIONS.find((option) => option.value === formula.operation)?.symbol;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <select
        aria-label="算法"
        className={INPUT_BASE_CLASS}
        value={formula.operation}
        onChange={(event) => onChange({ ...formula, operation: event.target.value as ComputedOperation })}
      >
        {COMPUTED_OPERATIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {sourceSelect('前面的數字', formula.leftFieldId, (leftFieldId) => onChange({ ...formula, leftFieldId }))}
      {symbol}
      {sourceSelect('後面的數字', formula.rightFieldId, (rightFieldId) => onChange({ ...formula, rightFieldId }))}
    </div>
  );
}

/** 選項清單：輸入後按 Enter 加入，可一次貼上用頓號、逗號或換行隔開的多個。 */
function OptionsEditor({ options, onChange }: { options: readonly string[]; onChange: (options: string[]) => void }) {
  const [text, setText] = useState('');

  function commit(input: string) {
    const added = input.split(/[、,，\r\n\t]/).map((option) => option.trim()).filter(Boolean);
    setText('');
    if (added.length > 0) onChange([...new Set([...options, ...added])]);
  }

  return (
    <div className="flex max-h-40 flex-wrap items-center gap-1.5 overflow-y-auto">
      {options.map((option) => (
        <span key={option} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
          {option}
          <button
            type="button"
            aria-label={`移除選項 ${option}`}
            className="text-slate-400 hover:text-red-500"
            onClick={() => onChange(options.filter((each) => each !== option))}
          >
            ✕
          </button>
        </span>
      ))}
      <input
        type="text"
        aria-label="新增選項"
        placeholder="加選項，按 Enter（可用「、」一次加多個）"
        className={`${INPUT_BASE_CLASS} w-80 max-w-full`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => commit(text)}
        onPaste={(event) => {
          // 從 Excel 複製一整欄：單行輸入框會把換行吃掉、黏成一個選項，所以自己處理。
          const pasted = event.clipboardData.getData('text');
          if (!/[\n\t]/.test(pasted)) return;
          event.preventDefault();
          commit(pasted);
        }}
        onKeyDown={(event) => {
          // 注音選字中的 Enter 不算。
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          commit(text);
        }}
      />
    </div>
  );
}
