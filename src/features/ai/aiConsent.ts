/**
 * One-time permission before the app sends anything to a third-party AI
 * service (OpenAI): Gio chat and Scan to Fill. Stored per account on this
 * device. If storage fails, the person is asked again, never assumed to agree.
 */
export const AI_CONSENT_VERSION = 1;

export type ConsentStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export const aiConsentKey = (userId: string) => `aiConsent:v${AI_CONSENT_VERSION}:${userId}`;

export async function hasAiConsent(store: ConsentStore, userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    return (await store.getItem(aiConsentKey(userId))) === 'granted';
  } catch {
    return false;
  }
}

export async function recordAiConsent(store: ConsentStore, userId: string | undefined): Promise<void> {
  if (!userId) return;
  try {
    await store.setItem(aiConsentKey(userId), 'granted');
  } catch {
    // Not saved: the person is simply asked again next time.
  }
}
