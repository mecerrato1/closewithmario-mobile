// Light taps for the few moments that deserve one: something saved, something
// failed, something about to be removed. Never the only feedback, since many
// people have haptics off. Does nothing on a build without the native module.
type HapticsModule = typeof import('expo-haptics');

let cached: HapticsModule | null | undefined;

function load(): HapticsModule | null {
  if (cached === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      cached = require('expo-haptics') as HapticsModule;
    } catch {
      cached = null;
    }
  }
  return cached;
}

function fire(run: (haptics: HapticsModule) => Promise<void>) {
  const haptics = load();
  if (!haptics) return;
  try {
    run(haptics).catch(() => undefined);
  } catch {
    // An older build without the native module.
  }
}

/** A save or send went through. */
export const hapticSuccess = () => fire((h) => h.notificationAsync(h.NotificationFeedbackType.Success));
/** A save or send failed. */
export const hapticError = () => fire((h) => h.notificationAsync(h.NotificationFeedbackType.Error));
/** A destructive action is being confirmed. */
export const hapticWarning = () => fire((h) => h.notificationAsync(h.NotificationFeedbackType.Warning));
