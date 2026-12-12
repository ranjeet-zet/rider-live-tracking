/**
 * Single source of truth for the tracking screen.
 * Every transport (snapshot, WebSocket, polling, FCM) funnels into this reducer, so
 * ordering / dedupe / "status never goes backwards" rules live in exactly one place.
 */
import {
  LinkState,
  OrderSnapshot,
  OrderStatus,
  RiderLocation,
  ServerEvent,
  STATUS_RANK,
  Transport,
} from '../types';

const TRAIL_LIMIT = 60;

export interface TrackingState {
  loading: boolean;
  error?: string;
  snapshot?: OrderSnapshot;
  status?: OrderStatus;
  estimatedArrival?: string;
  /** Latest known rider position (highest seq we've seen). */
  location?: RiderLocation;
  /** Recent path, oldest → newest. Includes back-filled points from offline batches. */
  trail: RiderLocation[];
  /** true when the last update was a back-fill batch: UI should jump, not animate through every point. */
  lastUpdateWasBatch: boolean;
  transport: Transport;
  link: LinkState;
  /** Customer-side clock time of last message from the server on any transport. */
  lastServerContactAt?: number;
}

export type TrackingAction =
  | { type: 'SNAPSHOT'; snapshot: OrderSnapshot }
  | { type: 'EVENTS'; events: ServerEvent[]; receivedAt: number }
  | { type: 'TRANSPORT'; transport: Transport; link: LinkState }
  | { type: 'ERROR'; error: string };

export const initialTrackingState: TrackingState = {
  loading: true,
  trail: [],
  lastUpdateWasBatch: false,
  transport: 'NONE',
  link: 'CONNECTING',
};

function mergeLocations(state: TrackingState, incoming: RiderLocation[]): TrackingState {
  const lastSeq = state.location?.seq ?? 0;
  // Drop duplicates + anything older than what we already show (out-of-order delivery,
  // replay after reconnect, polling overlapping with socket).
  const fresh = incoming.filter((l) => l.seq > lastSeq).sort((a, b) => a.seq - b.seq);
  if (!fresh.length) {return state;}
  const trail = [...state.trail, ...fresh].slice(-TRAIL_LIMIT);
  return {
    ...state,
    location: fresh[fresh.length - 1],
    trail,
    lastUpdateWasBatch: fresh.length > 1,
  };
}

function mergeStatus(state: TrackingState, status: OrderStatus): TrackingState {
  if (state.status && STATUS_RANK[status] < STATUS_RANK[state.status]) {return state;} // never regress
  return { ...state, status };
}

export function trackingReducer(state: TrackingState, action: TrackingAction): TrackingState {
  switch (action.type) {
    case 'SNAPSHOT': {
      const { snapshot } = action;
      let next: TrackingState = {
        ...state,
        loading: false,
        error: undefined,
        snapshot,
        estimatedArrival: snapshot.estimatedArrival ?? state.estimatedArrival,
      };
      next = mergeStatus(next, snapshot.status);
      if (snapshot.lastLocation) {next = mergeLocations(next, [snapshot.lastLocation]);}
      return next;
    }
    case 'EVENTS': {
      let next: TrackingState = { ...state, lastServerContactAt: action.receivedAt };
      for (const e of action.events) {
        switch (e.type) {
          case 'LOCATION':
            next = mergeLocations(next, [e.location]);
            break;
          case 'LOCATION_BATCH':
            next = mergeLocations(next, e.locations);
            break;
          case 'ETA':
            next = { ...next, estimatedArrival: e.estimatedArrival };
            break;
          case 'STATUS':
            next = mergeStatus(next, e.status);
            break;
          case 'PONG':
            break;
        }
      }
      return next;
    }
    case 'TRANSPORT':
      if (state.transport === action.transport && state.link === action.link) {return state;}
      return { ...state, transport: action.transport, link: action.link };
    case 'ERROR':
      // Keep showing whatever data we already have; only surface the error if we have nothing.
      return { ...state, loading: false, error: action.error };
    default:
      return state;
  }
}
