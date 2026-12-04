// Where Capture Leads keeps what the officer has open and typed. It lives outside the screens so
// switching tabs, rotating or backgrounding the app loses nothing; it is also saved on the device
// so a draft event comes back if the system closes the app. Screens close only from their own
// Back, Close or Cancel controls.
import { useSyncExternalStore } from 'react';
import type { CaptureDetail, CaptureEventForm, CaptureOverview } from './captureLeadsTypes';

export type CaptureView =
  | { kind: 'home' }
  | { kind: 'form'; returnTo: 'home' | { eventId: string } }
  | { kind: 'detail'; eventId: string };

export type CaptureLeadsState = {
  userId: string | null;
  open: boolean;
  view: CaptureView;
  showQr: boolean;
  /** Which QR the home screen shows. Buyer is the default. */
  qrTab: 'buyer' | 'realtor';
  /** The "Where are you?" label on the Realtor QR, as typed. */
  realtorPlace: string;
  form: CaptureEventForm | null;
  /** Selected attendee keys per event id. */
  selection: Record<string, string[]>;
  /** Last loaded data, shown while a fresh copy loads. Not saved to the device. */
  overview: CaptureOverview | null;
  details: Record<string, CaptureDetail>;
};

export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const STORAGE_PREFIX = 'captureLeads:v1:';
const empty = (userId: string | null): CaptureLeadsState => ({
  userId,
  open: false,
  view: { kind: 'home' },
  showQr: false,
  qrTab: 'buyer',
  realtorPlace: '',
  form: null,
  selection: {},
  overview: null,
  details: {},
});

type Saved = Pick<CaptureLeadsState, 'open' | 'view' | 'form' | 'selection' | 'qrTab' | 'realtorPlace'>;

export function createCaptureLeadsStore(storage: KeyValueStore | null, saveDelayMs = 300) {
  let state = empty(null);
  const listeners = new Set<() => void>();
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const emit = () => listeners.forEach((listener) => listener());

  function persist() {
    if (!storage || !state.userId) return;
    const key = STORAGE_PREFIX + state.userId;
    const saved: Saved = {
      open: state.open,
      view: state.view,
      form: state.form,
      selection: state.selection,
      qrTab: state.qrTab,
      realtorPlace: state.realtorPlace,
    };
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void storage.setItem(key, JSON.stringify(saved)).catch(() => undefined);
    }, saveDelayMs);
  }

  function set(patch: Partial<CaptureLeadsState> | ((current: CaptureLeadsState) => Partial<CaptureLeadsState>)) {
    const next = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...next };
    emit();
    persist();
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set,

    /** Switches to this account, restoring anything it left open. Another account's state is dropped. */
    async load(userId: string | null) {
      if (state.userId === userId) return;
      state = empty(userId);
      emit();
      if (!storage || !userId) return;
      try {
        const raw = await storage.getItem(STORAGE_PREFIX + userId);
        if (!raw || state.userId !== userId) return;
        const saved = JSON.parse(raw) as Partial<Saved>;
        state = {
          ...state,
          open: saved.open === true,
          view: saved.view && typeof saved.view === 'object' && 'kind' in saved.view ? saved.view : { kind: 'home' },
          form: saved.form ?? null,
          selection: saved.selection && typeof saved.selection === 'object' ? saved.selection : {},
          qrTab: saved.qrTab === 'realtor' ? 'realtor' : 'buyer',
          realtorPlace: typeof saved.realtorPlace === 'string' ? saved.realtorPlace.slice(0, 500) : '',
        };
        emit();
      } catch {
        // A damaged saved copy is ignored; the screen starts fresh.
      }
    },

    /** Sign-out: forget everything for this account, on the device too. */
    async clear() {
      const userId = state.userId;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      state = empty(null);
      emit();
      if (storage && userId) await storage.removeItem(STORAGE_PREFIX + userId).catch(() => undefined);
    },
  };
}

export type CaptureLeadsStore = ReturnType<typeof createCaptureLeadsStore>;

let sharedStore: CaptureLeadsStore | null = null;

/** The app's one store, saved with AsyncStorage. Loaded lazily so node tests never touch it. */
export function captureLeadsStore(): CaptureLeadsStore {
  if (!sharedStore) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AsyncStorage = require('@react-native-async-storage/async-storage').default as KeyValueStore;
    sharedStore = createCaptureLeadsStore(AsyncStorage);
  }
  return sharedStore;
}

export function useCaptureLeadsState(): CaptureLeadsState {
  const store = captureLeadsStore();
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
