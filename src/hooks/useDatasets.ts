/** 訂閱數據表清單、單一數據表與其資料的 hook。 */
import { useEffect, useState } from 'react';
import { subscribeDataset, subscribeDatasetRecords, subscribeDatasets } from '../services/datasetService';
import type { Dataset, DatasetRecord } from '../types/dataset';

interface UseDatasetsResult {
  datasets: Dataset[];
  loading: boolean;
  error: string | null;
}

export function useDatasets(): UseDatasetsResult {
  const [state, setState] = useState<UseDatasetsResult>({ datasets: [], loading: true, error: null });
  useEffect(
    () =>
      subscribeDatasets(
        (datasets) => setState({ datasets, loading: false, error: null }),
        (error) => setState((previous) => ({ ...previous, loading: false, error: error.message })),
      ),
    [],
  );
  return state;
}

interface UseDatasetResult {
  /** 讀取中或不存在為 null（用 loading 區分）。 */
  dataset: Dataset | null;
  records: DatasetRecord[];
  /** 資料太多，較舊的沒有載入。 */
  truncated: boolean;
  loading: boolean;
  error: string | null;
}

const LOADING: UseDatasetResult = { dataset: null, records: [], truncated: false, loading: true, error: null };

/** 換一張表時請以 `key` 重新掛載使用的元件，狀態才會重新開始。 */
export function useDataset(datasetId: string): UseDatasetResult {
  const [datasetState, setDatasetState] = useState<Pick<UseDatasetResult, 'dataset' | 'loading' | 'error'>>(LOADING);
  const [recordState, setRecordState] =
    useState<Pick<UseDatasetResult, 'records' | 'truncated' | 'loading' | 'error'>>(LOADING);

  useEffect(() => {
    const stopDataset = subscribeDataset(
      datasetId,
      (dataset) => setDatasetState({ dataset, loading: false, error: null }),
      (error) => setDatasetState((previous) => ({ ...previous, loading: false, error: error.message })),
    );
    const stopRecords = subscribeDatasetRecords(
      datasetId,
      (records, truncated) => setRecordState({ records, truncated, loading: false, error: null }),
      (error) => setRecordState((previous) => ({ ...previous, loading: false, error: error.message })),
    );
    return () => {
      stopDataset();
      stopRecords();
    };
  }, [datasetId]);

  return {
    dataset: datasetState.dataset,
    records: recordState.records,
    truncated: recordState.truncated,
    loading: datasetState.loading || recordState.loading,
    error: datasetState.error ?? recordState.error,
  };
}
