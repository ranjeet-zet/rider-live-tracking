/**
 * All user-facing wording for the tracking screen lives here, as pure functions,
 * so the rules ("when do we say Arriving now?") are unit-tested and not buried in JSX.
 */
import { OrderStatus } from '../types';

/** Only claim "Arriving now" when the rider is physically close, not just because the ETA ran out. */
export const ARRIVING_RADIUS_KM = 0.15;

export function etaHeadline(distanceKm: number | undefined, etaIso: string | undefined, now: number): string {
  if (distanceKm !== undefined && distanceKm <= ARRIVING_RADIUS_KM) {return 'Arriving now';}
  if (!etaIso) {return 'On the way';}
  const sec = (new Date(etaIso).getTime() - now) / 1000;
  if (sec <= 0) {return 'Arriving shortly';} // ETA passed but rider not here yet: don't lie
  if (sec <= 60) {return 'Less than a minute away';}
  return `Arriving in ${Math.ceil(sec / 60)} min`; // ceil: "1 min" must never show when 90s are left
}

export function formatDistance(km: number): string {
  if (km < 1) {return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;}
  return `${km.toFixed(1)} km`;
}

export function formatClock(t: number | string): string {
  return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDuration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** ₹ with Indian digit grouping (1,23,456), without relying on Intl locale data. */
export function formatRupees(amount: number): string {
  const [int, dec] = amount.toFixed(amount % 1 ? 2 : 0).split('.');
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${rest ? `${rest},${last3}` : last3}${dec ? `.${dec}` : ''}`;
}

export const STEP_LABELS = ['Ordered', 'Packed', 'Picked up', 'On the way', 'Delivered'] as const;

/** Index of the step currently in progress. DELIVERED = every step done. */
export const STATUS_STEP: Record<OrderStatus, number> = {
  NOT_READY: 1,
  PICKED: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  NOT_READY: 'Preparing',
  PICKED: 'Packed',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
};

/** Compact time-left for cards: "8 min", "<1 min", "Now". */
export function etaShort(etaIso: string | undefined, now: number): string {
  if (!etaIso) {return '—';}
  const sec = (Date.parse(etaIso) - now) / 1000;
  if (sec <= 15) {return 'Now';}
  if (sec < 60) {return '<1 min';}
  return `${Math.ceil(sec / 60)} min`;
}

/** "Today, 2:39 PM" / "Yesterday, 2:39 PM" / "9 Dec, 2:39 PM". */
export function formatDay(iso: string, now: number): string {
  const d = new Date(iso);
  const today = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(d)) / 86_400_000);
  const day =
    days === 0
      ? 'Today'
      : days === 1
        ? 'Yesterday'
        : `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
  return `${day}, ${formatClock(iso)}`;
}
