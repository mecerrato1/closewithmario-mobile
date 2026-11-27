import { useCallback, useEffect, useRef, useState } from 'react';

import { API_BASE_URL } from '../../lib/apiBaseUrl';
import { authenticatedFetch } from '../../lib/authenticatedFetch';
import { ADMIN_ATTENTION_PATH, parseAdminAttention, type AdminAttention } from './adminAttention';

export function useAdminAttention(userId: string | undefined, enabled: boolean) {
  const [state, setState] = useState<{ userId: string; data: AdminAttention | null; failed: boolean }>({
    userId: '', data: null, failed: false,
  });
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled || !userId) return;
    const id = ++request.current;
    setLoading(true);
    try {
      const response = await authenticatedFetch(`${API_BASE_URL}${ADMIN_ATTENTION_PATH}`, {
        headers: { Accept: 'application/json' },
      });
      const data = response.ok ? parseAdminAttention(await response.json()) : null;
      if (!data) throw new Error('administrator items unavailable');
      if (id === request.current) setState({ userId, data, failed: false });
    } catch {
      // Keep the last result, but say it could not be checked.
      if (id === request.current) {
        setState((previous) => ({ userId, data: previous.userId === userId ? previous.data : null, failed: true }));
      }
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [enabled, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const current = enabled && state.userId === userId;
  return { data: current ? state.data : null, failed: current && state.failed, loading, refresh };
}
