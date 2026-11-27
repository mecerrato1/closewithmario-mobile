import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { loadAssistantAccess } from '../session/assistantAccess';
import { unwrapLookup } from '../session/lookup';

export type OwnPipeline = { hasProfile: boolean; assists: boolean };

/**
 * Whether a super admin is also a loan officer, and also assists. Their role says neither.
 * A failed lookup is reported, never read as "not a loan officer".
 */
export function useOwnPipeline(userId: string | undefined, email: string | undefined, enabled: boolean) {
  const [state, setState] = useState<{ userId: string; pipeline: OwnPipeline | null; error: boolean }>({
    userId: '', pipeline: null, error: false,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !userId || !email) return;
    let cancelled = false;
    setState({ userId, pipeline: null, error: false });
    (async () => {
      const profile = unwrapLookup(
        await supabase.from('loan_officers').select('id').eq('user_id', userId).eq('active', true).maybeSingle()
      );
      const access = profile ? await loadAssistantAccess(userId, email) : null;
      return { hasProfile: Boolean(profile), assists: Boolean(access) };
    })().then(
      (pipeline) => { if (!cancelled) setState({ userId, pipeline, error: false }); },
      () => { if (!cancelled) setState({ userId, pipeline: null, error: true }); }
    );
    return () => { cancelled = true; };
  }, [attempt, email, enabled, userId]);

  const current = state.userId === userId;
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { pipeline: current ? state.pipeline : null, error: current && state.error, retry };
}
