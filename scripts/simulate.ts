/**
 * Headless run of the data layer (no UI) against the mock backend.
 * Prints how state evolves through rider dead zones, socket drops, offline customer, and delivery.
 */
import { mockDeps } from '../src/mock/mockBackend';
import { TrackingConnection } from '../src/hooks/TrackingConnection';
import { initialTrackingState, trackingReducer, TrackingAction, TrackingState } from '../src/hooks/trackingReducer';

let state: TrackingState = initialTrackingState;
const t0 = Date.now();
const log = (msg: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s] ${msg}`);

let lastLink = '';
const dispatch = (a: TrackingAction) => {
  const prev = state;
  state = trackingReducer(state, a);
  if (a.type === 'ERROR') log(`error: ${a.error} (will retry)`);
  if (a.type === 'SNAPSHOT') log(`snapshot: status=${state.status} seq=${state.location?.seq ?? '-'}`);
  if (state.link !== lastLink) { log(`link → ${state.link} via ${state.transport}`); lastLink = state.link; }
  if (state.location?.seq !== prev.location?.seq) {
    const age = ((Date.now() - state.location!.ts) / 1000).toFixed(0);
    log(`rider seq=${state.location!.seq}${state.lastUpdateWasBatch ? ' (BATCH back-fill)' : ''} pointAge=${age}s trail=${state.trail.length}`);
  }
  if (state.status !== prev.status) log(`status → ${state.status}`);
};

const conn = new TrackingConnection('12345', mockDeps, dispatch, {
  heartbeatMs: 4000, pongTimeoutMs: 2000, pollMs: 2000, backoffBaseMs: 1000, backoffMaxMs: 8000,
});
conn.start();

setTimeout(() => { log('>>> customer phone goes OFFLINE'); conn.setOnline(false); }, 76_000);
setTimeout(() => { log('>>> customer phone back ONLINE'); conn.setOnline(true); }, 82_000);

const done = setInterval(() => {
  if (state.status === 'DELIVERED') {
    log(`done. final link=${state.link} transport=${state.transport}`);
    conn.stop(); clearInterval(done); process.exit(0);
  }
}, 500);
setTimeout(() => { log('TIMEOUT'); process.exit(1); }, 150_000);
