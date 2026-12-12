import {it, expect} from '@jest/globals';
import {initialTrackingState, trackingReducer} from '../src/hooks/trackingReducer';
import {RiderLocation} from '../src/types';

const loc = (seq: number): RiderLocation => ({lat: 12.9, lng: 77.6, seq, ts: 1_000 * seq});

it('ignores duplicate and older points, jumps on batch back-fill', () => {
  let s = trackingReducer(initialTrackingState, {type: 'EVENTS', receivedAt: 0, events: [{type: 'LOCATION', orderId: '1', location: loc(5)}]});
  s = trackingReducer(s, {type: 'EVENTS', receivedAt: 0, events: [{type: 'LOCATION', orderId: '1', location: loc(3)}]});
  expect(s.location?.seq).toBe(5);
  s = trackingReducer(s, {type: 'EVENTS', receivedAt: 0, events: [{type: 'LOCATION_BATCH', orderId: '1', locations: [loc(8), loc(6), loc(5), loc(7)]}]});
  expect(s.location?.seq).toBe(8);
  expect(s.trail.map(l => l.seq)).toEqual([5, 6, 7, 8]);
  expect(s.lastUpdateWasBatch).toBe(true);
});

it('never moves status backwards', () => {
  let s = trackingReducer(initialTrackingState, {type: 'EVENTS', receivedAt: 0, events: [{type: 'STATUS', orderId: '1', status: 'DELIVERED'}]});
  s = trackingReducer(s, {type: 'EVENTS', receivedAt: 0, events: [{type: 'STATUS', orderId: '1', status: 'OUT_FOR_DELIVERY'}]});
  expect(s.status).toBe('DELIVERED');
});
