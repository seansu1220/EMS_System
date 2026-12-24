/** 訂閱標案清單。 */
import { useEffect, useState } from 'react';
import { subscribeTenders } from '../services/tenderService';
import type { Tender } from '../types/tender';

interface UseTendersResult {
  tenders: Tender[];
  loading: boolean;
  error: string | null;
}

export function useTenders(): UseTendersResult {
  const [state, setState] = useState<UseTendersResult>({ tenders: [], loading: true, error: null });
  useEffect(
    () =>
      subscribeTenders(
        (tenders) => setState({ tenders, loading: false, error: null }),
        (error) => setState((previous) => ({ ...previous, loading: false, error: error.message })),
      ),
    [],
  );
  return state;
}
