/** 數據表的名稱、分類、說明三個輸入框（建表與設定共用）。 */
import { DATASET_LAYOUTS, DATASET_LIMITS } from '../../config/datasets';
import type { DatasetDraft } from '../../types/dataset';
import { FieldLabel, INPUT_CLASS, TEXTAREA_CLASS } from '../ui';

export type DatasetInfo = Pick<DatasetDraft, 'name' | 'group' | 'description' | 'layout' | 'pinned'>;

export function DatasetInfoFields({
  info,
  groups,
  onChange,
}: {
  info: DatasetInfo;
  /** 已經用過的分類，供選用。 */
  groups: readonly string[];
  onChange: (info: DatasetInfo) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <FieldLabel htmlFor="dataset-name" required>名稱</FieldLabel>
        <input
          id="dataset-name"
          type="text"
          maxLength={DATASET_LIMITS.maxNameLength}
          placeholder="例如：每月到院前預警比率"
          className={INPUT_CLASS}
          value={info.name}
          onChange={(event) => onChange({ ...info, name: event.target.value })}
        />
      </div>
      <div>
        <FieldLabel htmlFor="dataset-group" optional>分類</FieldLabel>
        <input
          id="dataset-group"
          type="text"
          list="dataset-groups"
          maxLength={DATASET_LIMITS.maxNameLength}
          placeholder="例如：救護品質、訓練、耗材"
          className={INPUT_CLASS}
          value={info.group}
          onChange={(event) => onChange({ ...info, group: event.target.value })}
        />
        <datalist id="dataset-groups">
          {groups.map((group) => <option key={group} value={group} />)}
        </datalist>
      </div>
      <div className="sm:col-span-2">
        <FieldLabel htmlFor="dataset-description" optional>說明</FieldLabel>
        <textarea
          id="dataset-description"
          rows={2}
          placeholder="資料從哪裡來、怎麼算、誰要用"
          className={TEXTAREA_CLASS}
          value={info.description}
          onChange={(event) => onChange({ ...info, description: event.target.value })}
        />
      </div>
      <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-700 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">呈現方式</legend>
        {DATASET_LAYOUTS.map((option) => (
          <label key={option.value} className="flex items-center gap-1.5">
            <input
              type="radio"
              name="dataset-layout"
              checked={info.layout === option.value}
              onChange={() => onChange({ ...info, layout: option.value })}
            />
            {option.label}
            <span className="text-xs text-slate-500">{option.hint}</span>
          </label>
        ))}
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={info.pinned}
            onChange={(event) => onChange({ ...info, pinned: event.target.checked })}
          />
          顯示在首頁
        </label>
      </fieldset>
    </div>
  );
}
