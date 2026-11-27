import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { callbackLeadKey, type CallbackOwners, type ScopedCallback } from './callbackScope';

const CHUNK = 100;

/** Looks up whose lead each callback is on. Only needed by people who assist someone. */
export function useCallbackOwners(callbacks: ScopedCallback[], enabled: boolean): CallbackOwners {
  const [owners, setOwners] = useState<CallbackOwners>({});
  const wanted = useMemo(
    () => [...new Set(callbacks.map(callbackLeadKey).filter((key): key is string => !!key))].sort().join(','),
    [callbacks]
  );

  useEffect(() => {
    if (!enabled || !wanted) return;
    let cancelled = false;
    const load = async (prefix: 'lead' | 'meta', table: 'leads' | 'meta_ads') => {
      const ids = wanted.split(',').filter((key) => key.startsWith(`${prefix}:`)).map((key) => key.slice(prefix.length + 1));
      const found: CallbackOwners = {};
      for (let i = 0; i < ids.length; i += CHUNK) {
        const { data, error } = await supabase.from(table).select('id, lo_id').in('id', ids.slice(i, i + CHUNK));
        // Unknown stays unknown, so the reminder remains visible.
        if (error) break;
        for (const row of data ?? []) found[`${prefix}:${row.id}`] = row.lo_id ?? null;
      }
      return found;
    };
    Promise.all([load('lead', 'leads'), load('meta', 'meta_ads')])
      .then(([leads, meta]) => {
        if (!cancelled) setOwners((previous) => ({ ...previous, ...leads, ...meta }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [wanted, enabled]);

  return owners;
}
