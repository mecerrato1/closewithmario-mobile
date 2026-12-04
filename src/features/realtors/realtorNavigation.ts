// Lets a screen outside the Realtors tab (Capture Leads) open a Realtor's detail screen or ask the
// Realtors list to load again, without threading props through every tab.
import { useSyncExternalStore } from 'react';

export type RealtorNavigationState = {
  /** A Realtor to open in the Realtors tab, waiting for that tab to pick it up. */
  pendingRealtorId: string | null;
  /** Goes up whenever the Realtors list should load again. */
  listVersion: number;
};

let state: RealtorNavigationState = { pendingRealtorId: null, listVersion: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<RealtorNavigationState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function openRealtorInRealtorsTab(realtorId: string) {
  set({ pendingRealtorId: realtorId });
}

/** Hands the waiting Realtor to whoever opens it, once. */
export function takePendingRealtor(): string | null {
  const id = state.pendingRealtorId;
  if (id) set({ pendingRealtorId: null });
  return id;
}

export function realtorsListChanged() {
  set({ listVersion: state.listVersion + 1 });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => state;

export function useRealtorNavigation(): RealtorNavigationState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
