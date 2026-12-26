export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '--:--';
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Where a jump of `delta` seconds lands within the seekable range. */
export function seekTarget(current: number, delta: number, start: number, end: number): number {
  return Math.min(Math.max(current + delta, start), Math.max(start, end));
}
