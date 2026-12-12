// Shared contracts between the customer app and the (mock) backend.

export type OrderStatus = 'NOT_READY' | 'PICKED' | 'OUT_FOR_DELIVERY' | 'DELIVERED';

/** Status only ever moves forward. Used to ignore stale/out-of-order status events. */
export const STATUS_RANK: Record<OrderStatus, number> = {
  NOT_READY: 0,
  PICKED: 1,
  OUT_FOR_DELIVERY: 2,
  DELIVERED: 3,
};

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RiderLocation extends LatLng {
  /** Time the GPS fix was taken ON THE RIDER'S PHONE (epoch ms), not when the server got it. */
  ts: number;
  /** Monotonic per-order sequence number assigned by the rider app. Used for ordering + dedupe. */
  seq: number;
  heading?: number;
  speedKmph?: number;
}

export type VehicleType = 'BIKE' | 'EV_SCOOTER' | 'CYCLE';

export interface RiderDetails {
  name: string;
  /** Masked number for display only, e.g. "+91 98xxxxxx21". */
  phoneMasked: string;
  /** Number-masking/bridge reference. The app dials this, never the rider's real number. */
  callRef: string;
  vehicleType: VehicleType;
  vehicleNumber?: string;
}

export interface OrderDetails {
  productName: string;
  imageUrl: string;
  isCod: boolean;
  codAmount?: number;
  /** Order total in ₹. */
  amount?: number;
  /** e.g. "3 items". */
  itemsLabel?: string;
}

/** Response of GET /orders/:id (the "get/12345" call). */
export interface OrderSnapshot {
  orderId: string;
  status: OrderStatus;
  estimatedArrival?: string; // ISO date-time
  placedAt?: string; // ISO date-time
  pickedAt?: string; // ISO date-time
  deliveredAt?: string; // ISO date-time, set by the server when status becomes DELIVERED
  /** Store → door road distance (known at dispatch), for the delivered summary. */
  tripDistanceKm?: number;
  storeName?: string;
  destination: LatLng;
  /** Human-readable drop address, shown in the details sheet. */
  deliveryAddress?: { label: string; line: string };
  rider?: RiderDetails;
  order: OrderDetails;
  lastLocation?: RiderLocation;
}

/** Everything the server can push, over any transport (WebSocket, polling, FCM). */
export type ServerEvent =
  | { type: 'LOCATION'; orderId: string; location: RiderLocation }
  /** Rider came back online and flushed its offline queue: several old points at once. */
  | { type: 'LOCATION_BATCH'; orderId: string; locations: RiderLocation[] }
  | { type: 'ETA'; orderId: string; estimatedArrival: string }
  | { type: 'STATUS'; orderId: string; status: OrderStatus }
  | { type: 'PONG' };

/** Messages the client sends on the socket. */
export type ClientMessage =
  | { type: 'SUBSCRIBE'; orderId: string; lastSeq: number } // lastSeq lets the server replay what we missed
  | { type: 'PING' };

export type Transport = 'WEBSOCKET' | 'POLLING' | 'NONE';

/** What the UI shows about connection quality. */
export type LinkState =
  | 'CONNECTING' // first load
  | 'LIVE' // WebSocket open and healthy
  | 'DEGRADED' // socket down, falling back to HTTP polling
  | 'OFFLINE' // customer's own phone has no network
  | 'ENDED'; // order no longer out for delivery; live channels closed on purpose

/** Minimal socket surface, so the hook works with a real WebSocket or the mock. */
export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
}

/** Injected dependencies. Swap the mock for real implementations without touching the hook. */
export interface TrackingDeps {
  getOrder(orderId: string): Promise<OrderSnapshot>;
  /** Polling fallback: events with seq > sinceSeq, plus latest ETA/status. */
  getUpdates(orderId: string, sinceSeq: number): Promise<ServerEvent[]>;
  createSocket(channel: string): SocketLike;
  /** FCM data messages. Returns an unsubscribe fn. */
  subscribePush(handler: (event: ServerEvent) => void): () => void;
}

/** Row of GET /orders (home + orders list). */
export interface OrderSummary {
  orderId: string;
  status: OrderStatus;
  productName: string;
  itemsLabel: string;
  imageUrl: string;
  amount: number;
  isCod: boolean;
  riderName?: string;
  placedAt: string;
  estimatedArrival?: string;
  deliveredAt?: string;
  distanceLeftKm?: number;
}
