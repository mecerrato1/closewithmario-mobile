// Wall-clock times in an IANA time zone, as the website's src/lib/leadCapture.ts does them.
// The server converts the wall time to UTC and rejects times skipped by daylight saving.

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

type WallParts = { year: number; month: number; day: number; hour: number; minute: number };
const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const pad = (value: number) => String(value).padStart(2, '0');

function wallParts(date: Date, timeZone: string): WallParts {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  if (typeof format.formatToParts === 'function') {
    const parts = format.formatToParts(date);
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const result = { year: read('year'), month: read('month'), day: read('day'), hour: read('hour') % 24, minute: read('minute') };
    if (Object.values(result).every(Number.isFinite)) return result;
  }
  // Fallback for engines without formatToParts: "12/03/2026, 14:05".
  const match = /(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})/.exec(format.format(date));
  if (!match) throw new Error('Could not read the time in that time zone.');
  const [, month, day, year, hour, minute] = match.map(Number);
  return { year, month, day, hour: hour % 24, minute };
}

function formatWall(parts: WallParts) {
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

/** UTC instant shown as a wall-clock "YYYY-MM-DDTHH:mm" in the zone. */
export function utcToZonedLocal(value: Date | string, timeZone: string) {
  return formatWall(wallParts(new Date(value), timeZone));
}

export function isWallTime(value: string) {
  return LOCAL_PATTERN.test(value);
}

/** A wall time as a Date whose device-local fields match it, for the date pickers. */
export function wallToPickerDate(local: string): Date {
  const match = LOCAL_PATTERN.exec(local);
  if (!match) return new Date();
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

/** The picker's device-local fields as a wall time. */
export function pickerDateToWall(date: Date) {
  return formatWall({
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
  });
}

/** Replaces the date or the time of a wall time, keeping the other half. */
export function mergeWall(current: string, picked: Date, part: 'date' | 'time') {
  const base = wallToPickerDate(current);
  if (part === 'date') base.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
  else base.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
  return pickerDateToWall(base);
}

/** "Thu, Dec 3 · 2:00 PM" for a wall time, without any time zone conversion. */
export function wallLabel(local: string) {
  const date = wallToPickerDate(local);
  const day = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const hours = date.getHours();
  const time = `${hours % 12 || 12}:${pad(date.getMinutes())} ${hours < 12 ? 'AM' : 'PM'}`;
  return { day, time };
}
