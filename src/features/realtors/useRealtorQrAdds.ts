// Which Realtors the officer's Realtor QR added. Extra information for the Realtors list: if it
// can't be read, the list behaves exactly as before (no chip, no tags, no error).
import { useCallback, useEffect, useRef, useState } from 'react';
import { captureLeadsApi } from '../captureLeads/captureLeadsClient';
import type { CaptureRealtorAdd } from '../captureLeads/captureLeadsTypes';
import { loadRealtorQrAdds } from './realtorQrFilter';

export function useRealtorQrAdds(enabled: boolean) {
  const [adds, setAdds] = useState<CaptureRealtorAdd[] | null>(null);
  const request = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) {
      setAdds(null);
      return;
    }
    const id = ++request.current;
    const result = await loadRealtorQrAdds(captureLeadsApi());
    if (id === request.current) setAdds(result);
  }, [enabled]);

  useEffect(() => {
    void reload();
    return () => {
      request.current += 1;
    };
  }, [reload]);

  return { adds, reload };
}
