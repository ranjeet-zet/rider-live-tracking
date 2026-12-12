import { useEffect, useState } from 'react';

/** Re-renders every `intervalMs` so "updated 40s ago" / ETA countdowns stay fresh. */
export function useNow(intervalMs = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatAgo(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) {return `${s}s ago`;}
  const m = Math.round(s / 60);
  return `${m} min ago`;
}

export function minutesUntil(iso: string | undefined, now: number) {
  if (!iso) {return undefined;}
  return Math.max(0, Math.round((new Date(iso).getTime() - now) / 60_000));
}
