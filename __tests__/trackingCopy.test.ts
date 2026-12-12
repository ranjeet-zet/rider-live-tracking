import { expect, test } from '@jest/globals';
import { etaHeadline, formatDistance, formatRupees } from '../src/screens/trackingCopy';
import { distanceKm } from '../src/utils/geo';

const NOW = Date.parse('2026-01-01T10:00:00Z');
const inSec = (s: number) => new Date(NOW + s * 1000).toISOString();

test('says "Arriving now" only when the rider is actually close', () => {
  expect(etaHeadline(0.1, inSec(300), NOW)).toBe('Arriving now');
  // ETA says ~90s but the rider is still 3 km out: must not claim "Arriving now"
  expect(etaHeadline(3, inSec(90), NOW)).toBe('Arriving in 2 min');
});

test('ETA wording rounds up and never lies when the ETA has passed', () => {
  expect(etaHeadline(2, inSec(45), NOW)).toBe('Less than a minute away');
  expect(etaHeadline(2, inSec(-30), NOW)).toBe('Arriving shortly');
  expect(etaHeadline(undefined, undefined, NOW)).toBe('On the way');
  expect(etaHeadline(5, inSec(601), NOW)).toBe('Arriving in 11 min');
});

test('formats distance and rupees for India', () => {
  expect(formatDistance(0.432)).toBe('430 m');
  expect(formatDistance(3.46)).toBe('3.5 km');
  expect(formatRupees(1499)).toBe('₹1,499');
  expect(formatRupees(123456)).toBe('₹1,23,456');
  expect(formatRupees(99)).toBe('₹99');
});

test('haversine distance is sane (Koramangala → HSR ≈ 3.6 km)', () => {
  const d = distanceKm({ lat: 12.9352, lng: 77.6245 }, { lat: 12.9116, lng: 77.6474 });
  expect(d).toBeGreaterThan(3.3);
  expect(d).toBeLessThan(3.8);
});
