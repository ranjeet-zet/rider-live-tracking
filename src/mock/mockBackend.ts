/**
 * Mock backend for the customer app.
 *
 * Several orders for one customer, each with its own simulated rider:
 *   - #12345 is the "chaos" trip: the RIDER goes offline for a while, queues GPS points and
 *     flushes them as a batch with their original (older) timestamps; the CUSTOMER's socket drops
 *     and has to reconnect; delivery completion also arrives as a push (FCM) data message
 *   - #12346 is a clean live trip
 *   - #12347 is still being packed and leaves the store after a short wait
 *   - three delivered orders form the history
 * REST calls occasionally fail on every order.
 */
import {
  ClientMessage,
  LatLng,
  OrderSnapshot,
  OrderStatus,
  OrderSummary,
  RiderDetails,
  RiderLocation,
  ServerEvent,
  SocketLike,
  TrackingDeps,
} from '../types';

const TICK_MS = 2000; // rider sends a GPS fix every tick (sped up for the demo)
// One GPS fix per tick at ~22 km/h: 2 s ticks → ~80 fixes per km. Real-time pace, so "6 min" means 6 minutes.
const POINTS_PER_KM = 80;
const TICKS_PER_MIN = 60000 / TICK_MS;
const REST_FAILURE_RATE = 0.1;

const CUSTOMER: LatLng = { lat: 12.9116, lng: 77.6474 }; // HSR Layout
const ADDRESS = { label: 'Home', line: 'Flat 302, 27th Main, Sector 2, HSR Layout, Bengaluru 560102' };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const latency = () => sleep(150 + Math.random() * 450);
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function km(a: LatLng, b: LatLng) {
  const dy = (b.lat - a.lat) * 111;
  const dx = (b.lng - a.lng) * 111 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

function buildRoute(a: LatLng, b: LatLng, n: number, wiggleSeed: number): LatLng[] {
  // Slightly wiggly line so the marker movement looks like a real road.
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const wiggle = Math.sin(t * Math.PI * 3 + wiggleSeed) * 0.0013 * Math.sin(t * Math.PI);
    return { lat: a.lat + (b.lat - a.lat) * t + wiggle, lng: a.lng + (b.lng - a.lng) * t - wiggle * 0.6 };
  });
}

interface Seed {
  orderId: string;
  productName: string;
  itemsLabel: string;
  imageUrl: string;
  isCod: boolean;
  amount: number;
  store: LatLng;
  storeName: string;
  rider: RiderDetails;
  initialStatus: OrderStatus;
  placedMinAgo: number;
  /** Orders not yet on the road: ticks until the rider leaves the store (NOT_READY turns PICKED halfway). */
  departAfterTicks?: number;
  /** OUT_FOR_DELIVERY orders: the rider starts this many minutes from the door. */
  etaMin?: number;
  /** Simulate rider dead zone + customer socket drop. */
  chaos?: boolean;
  /** History orders. */
  deliveredMinAgo?: number;
}

const RIDERS: Record<string, RiderDetails> = {
  ramesh: {
    name: 'Ramesh K',
    phoneMasked: '+91 98xxxxxx21',
    callRef: '+918047000000,,4412',
    vehicleType: 'EV_SCOOTER',
    vehicleNumber: 'KA 01 EV 4412',
  },
  suresh: {
    name: 'Suresh M',
    phoneMasked: '+91 97xxxxxx08',
    callRef: '+918047000000,,2231',
    vehicleType: 'BIKE',
    vehicleNumber: 'KA 05 MX 2231',
  },
  imran: {
    name: 'Imran S',
    phoneMasked: '+91 99xxxxxx64',
    callRef: '+918047000000,,7781',
    vehicleType: 'EV_SCOOTER',
    vehicleNumber: 'KA 51 EV 7781',
  },
  vikram: {
    name: 'Vikram R',
    phoneMasked: '+91 96xxxxxx37',
    callRef: '+918047000000,,5590',
    vehicleType: 'BIKE',
    vehicleNumber: 'KA 03 HN 5590',
  },
  anil: { name: 'Anil P', phoneMasked: '+91 90xxxxxx55', callRef: '+918047000000,,1002', vehicleType: 'CYCLE' },
};

const SEEDS: Seed[] = [
  {
    orderId: '12345',
    productName: 'boAt Rockerz 450 Bluetooth Headphones',
    itemsLabel: '1 item',
    imageUrl: 'https://picsum.photos/seed/headphones/200',
    isCod: true,
    amount: 1499,
    store: { lat: 12.9352, lng: 77.6245 },
    storeName: 'Koramangala store',
    rider: RIDERS.ramesh,
    initialStatus: 'OUT_FOR_DELIVERY',
    placedMinAgo: 14,
    etaMin: 2,
    chaos: true,
  },
  {
    orderId: '12346',
    productName: 'Amul Taaza Milk 1 L, Whole Wheat Bread, Eggs (12)',
    itemsLabel: '3 items',
    imageUrl: 'https://picsum.photos/seed/groceries/200',
    isCod: false,
    amount: 286,
    store: { lat: 12.9166, lng: 77.6211 },
    storeName: 'BTM Layout store',
    rider: RIDERS.suresh,
    initialStatus: 'OUT_FOR_DELIVERY',
    placedMinAgo: 11,
    etaMin: 6,
  },
  {
    orderId: '12348',
    productName: 'Nivea Men Face Wash, Gillette Mach3 Blades',
    itemsLabel: '2 items',
    imageUrl: 'https://picsum.photos/seed/grooming/200',
    isCod: false,
    amount: 548,
    store: { lat: 12.9719, lng: 77.6412 },
    storeName: 'Indiranagar store',
    rider: RIDERS.vikram,
    initialStatus: 'OUT_FOR_DELIVERY',
    placedMinAgo: 16,
    etaMin: 10,
  },
  {
    orderId: '12347',
    productName: 'Philips BT3211 Beard Trimmer',
    itemsLabel: '1 item',
    imageUrl: 'https://picsum.photos/seed/trimmer/200',
    isCod: false,
    amount: 1249,
    store: { lat: 12.9256, lng: 77.6630 },
    storeName: 'Agara store',
    rider: RIDERS.imran,
    initialStatus: 'PICKED',
    placedMinAgo: 5,
    departAfterTicks: 60,
  },
  {
    orderId: '12349',
    productName: 'Lenovo 65W USB-C Laptop Charger',
    itemsLabel: '1 item',
    imageUrl: 'https://picsum.photos/seed/charger/200',
    isCod: true,
    amount: 1899,
    store: { lat: 12.9352, lng: 77.6245 },
    storeName: 'Koramangala store',
    rider: RIDERS.ramesh,
    initialStatus: 'NOT_READY',
    placedMinAgo: 1,
    departAfterTicks: 150,
  },
  {
    orderId: '12340',
    productName: 'Mother Dairy Curd 400 g, Robusta Bananas',
    itemsLabel: '2 items',
    imageUrl: 'https://picsum.photos/seed/curd/200',
    isCod: false,
    amount: 118,
    store: { lat: 12.9166, lng: 77.6211 },
    storeName: 'BTM Layout store',
    rider: RIDERS.suresh,
    initialStatus: 'DELIVERED',
    placedMinAgo: 52,
    deliveredMinAgo: 38,
  },
  {
    orderId: '12301',
    productName: 'Nike Everyday Cushioned Socks (3 pairs)',
    itemsLabel: '1 item',
    imageUrl: 'https://picsum.photos/seed/socks/200',
    isCod: false,
    amount: 899,
    store: { lat: 12.9352, lng: 77.6245 },
    storeName: 'Koramangala store',
    rider: RIDERS.anil,
    initialStatus: 'DELIVERED',
    placedMinAgo: 60 * 26,
    deliveredMinAgo: 60 * 26 - 14,
  },
  {
    orderId: '12288',
    productName: 'Atomic Habits (Paperback)',
    itemsLabel: '1 item',
    imageUrl: 'https://picsum.photos/seed/book/200',
    isCod: true,
    amount: 399,
    store: { lat: 12.9166, lng: 77.6211 },
    storeName: 'BTM Layout store',
    rider: RIDERS.suresh,
    initialStatus: 'DELIVERED',
    placedMinAgo: 60 * 24 * 3,
    deliveredMinAgo: 60 * 24 * 3 - 11,
  },
  {
    orderId: '12270',
    productName: 'Sleepy Owl Cold Brew Packs, Oats 1 kg',
    itemsLabel: '2 items',
    imageUrl: 'https://picsum.photos/seed/coffee/200',
    isCod: false,
    amount: 642,
    store: { lat: 12.9256, lng: 77.663 },
    storeName: 'Agara store',
    rider: RIDERS.imran,
    initialStatus: 'DELIVERED',
    placedMinAgo: 60 * 24 * 6,
    deliveredMinAgo: 60 * 24 * 6 - 9,
  },
];

class OrderSimulation {
  readonly route: LatLng[];
  tick = 0;
  /** Ticks spent moving (route index). */
  moveTick = 0;
  status: OrderStatus;
  /** Points the SERVER has actually received (rider offline queue not included). */
  received: RiderLocation[] = [];
  /** Points stuck on the rider's phone while it has no network. */
  riderQueue: RiderLocation[] = [];
  etaIso?: string;
  pickedAt?: string;
  deliveredAt?: string;
  readonly placedAt: string;
  private readonly deadZone?: { from: number; to: number };
  private readonly socketDropAt?: number;

  sockets = new Set<MockSocket>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(readonly seed: Seed) {
    const n = Math.max(16, Math.round(km(seed.store, CUSTOMER) * POINTS_PER_KM));
    this.route = buildRoute(seed.store, CUSTOMER, n, Number(seed.orderId) % 7);
    this.status = seed.initialStatus;
    this.placedAt = minutesAgo(seed.placedMinAgo);
    if (seed.initialStatus === 'OUT_FOR_DELIVERY') {
      // Rider is already part-way: etaMin minutes of route left (the trip to the door takes 2 ticks more).
      const start = Math.max(0, this.route.length - 1 - Math.round((seed.etaMin ?? 3) * TICKS_PER_MIN) + 2);
      this.moveTick = start;
      this.pickedAt = minutesAgo(Math.max(1, Math.round(start / TICKS_PER_MIN)));
      if (start > 0) {this.received.push({ ...this.route[start - 1], ts: Date.now() - TICK_MS, seq: start, speedKmph: 22 });}
    }
    if (seed.chaos) {
      // Relative to where the rider starts: dead zone after ~20 s, customer socket drop after ~64 s.
      this.deadZone = { from: this.moveTick + 10, to: this.moveTick + 26 };
      this.socketDropAt = this.moveTick + 32;
    }
    if (seed.initialStatus === 'DELIVERED') {
      this.deliveredAt = minutesAgo(seed.deliveredMinAgo ?? 0);
      this.pickedAt = minutesAgo((seed.deliveredMinAgo ?? 0) + 8);
      this.moveTick = this.route.length - 1;
    }
    this.recomputeEta();
  }

  get live() {
    return this.status !== 'DELIVERED';
  }

  ensureRunning() {
    if (this.timer || !this.live) {return;}
    this.timer = setInterval(() => this.step(), TICK_MS);
  }

  stop() {
    if (this.timer) {clearInterval(this.timer);}
    this.timer = null;
  }

  private broadcast(e: ServerEvent) {
    this.sockets.forEach((s) => s.deliver(e));
  }

  private setStatus(status: OrderStatus) {
    this.status = status;
    const e: ServerEvent = { type: 'STATUS', orderId: this.seed.orderId, status };
    this.broadcast(e);
    pushHandlers.forEach((h) => h(e)); // FCM data message
  }

  private recomputeEta() {
    if (this.status === 'DELIVERED') {
      this.etaIso = undefined;
      return;
    }
    const wait = this.status === 'OUT_FOR_DELIVERY' ? 0 : Math.max(0, (this.seed.departAfterTicks ?? 0) - this.tick);
    const remaining = this.route.length - 1 - this.moveTick + wait;
    this.etaIso = new Date(Date.now() + remaining * TICK_MS).toISOString();
  }

  private step() {
    if (this.status === 'DELIVERED') {return;}
    this.tick++;

    // Waiting at the store.
    if (this.status !== 'OUT_FOR_DELIVERY') {
      const depart = this.seed.departAfterTicks ?? 0;
      if (this.status === 'NOT_READY' && this.tick >= depart / 2) {this.setStatus('PICKED');}
      if (this.tick >= depart) {
        this.pickedAt = new Date().toISOString();
        this.setStatus('OUT_FOR_DELIVERY');
      }
      this.recomputeEta();
      return;
    }

    const i = this.moveTick;
    const p = this.route[Math.min(i, this.route.length - 1)];
    const fix: RiderLocation = { ...p, ts: Date.now(), seq: i + 1, speedKmph: 18 + Math.random() * 10 };

    const riderOffline = !!this.deadZone && i >= this.deadZone.from && i < this.deadZone.to;
    if (riderOffline) {
      this.riderQueue.push(fix); // nothing reaches the server
    } else if (this.riderQueue.length) {
      // Rider is back: flush the offline queue + current fix in one go.
      const batch = [...this.riderQueue, fix];
      this.riderQueue = [];
      this.received.push(...batch);
      this.broadcast({ type: 'LOCATION_BATCH', orderId: this.seed.orderId, locations: batch });
    } else {
      this.received.push(fix);
      this.broadcast({ type: 'LOCATION', orderId: this.seed.orderId, location: fix });
    }

    // ETA recomputed every few ticks (server-side in reality: routing engine).
    if (i % 5 === 0) {
      this.recomputeEta();
      if (this.etaIso) {this.broadcast({ type: 'ETA', orderId: this.seed.orderId, estimatedArrival: this.etaIso });}
    }

    if (i === this.socketDropAt) {
      this.sockets.forEach((s) => s.serverDrop());
    }

    this.moveTick++;
    if (this.moveTick >= this.route.length + 2) {
      this.deliveredAt = new Date().toISOString();
      this.setStatus('DELIVERED');
      this.stop();
    }
  }

  private lastFix(): RiderLocation | undefined {
    if (this.received.length) {return this.received[this.received.length - 1];}
    if (this.status === 'DELIVERED') {return { ...CUSTOMER, ts: Date.parse(this.deliveredAt!), seq: this.route.length };}
    return undefined;
  }

  snapshot(): OrderSnapshot {
    const { seed } = this;
    return {
      orderId: seed.orderId,
      status: this.status,
      estimatedArrival: this.etaIso,
      placedAt: this.placedAt,
      pickedAt: this.pickedAt,
      deliveredAt: this.deliveredAt,
      tripDistanceKm: km(seed.store, CUSTOMER) * 1.15, // store → door road distance, known at dispatch
      destination: CUSTOMER,
      deliveryAddress: ADDRESS,
      storeName: seed.storeName,
      rider: seed.rider,
      order: {
        productName: seed.productName,
        imageUrl: seed.imageUrl,
        isCod: seed.isCod,
        codAmount: seed.isCod ? seed.amount : undefined,
        amount: seed.amount,
        itemsLabel: seed.itemsLabel,
      },
      lastLocation: this.lastFix(),
    };
  }

  summary(): OrderSummary {
    const last = this.lastFix();
    return {
      orderId: this.seed.orderId,
      status: this.status,
      productName: this.seed.productName,
      itemsLabel: this.seed.itemsLabel,
      imageUrl: this.seed.imageUrl,
      amount: this.seed.amount,
      isCod: this.seed.isCod,
      riderName: this.seed.rider.name,
      placedAt: this.placedAt,
      estimatedArrival: this.etaIso,
      deliveredAt: this.deliveredAt,
      distanceLeftKm: this.status === 'OUT_FOR_DELIVERY' && last ? km(last, CUSTOMER) : undefined,
    };
  }

  updatesSince(seq: number): ServerEvent[] {
    const missed = this.received.filter((l) => l.seq > seq);
    const events: ServerEvent[] = [];
    if (missed.length) {events.push({ type: 'LOCATION_BATCH', orderId: this.seed.orderId, locations: missed });}
    if (this.etaIso) {events.push({ type: 'ETA', orderId: this.seed.orderId, estimatedArrival: this.etaIso });}
    events.push({ type: 'STATUS', orderId: this.seed.orderId, status: this.status });
    return events;
  }
}

const sims = new Map<string, OrderSimulation>();
const pushHandlers = new Set<(e: ServerEvent) => void>();

function sim(orderId: string): OrderSimulation {
  let s = sims.get(orderId);
  if (!s) {
    const seed = SEEDS.find((x) => x.orderId === orderId);
    if (!seed) {throw new Error(`404 order ${orderId} not found`);}
    s = new OrderSimulation(seed);
    sims.set(orderId, s);
  }
  s.ensureRunning();
  return s;
}

/** In-memory stand-in for a WebSocket on channel `order/{id}`. */
class MockSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private closed = false;
  private s: OrderSimulation;

  constructor(channel: string) {
    const orderId = channel.replace(/^order\//, '');
    this.s = sim(orderId);
    setTimeout(() => {
      if (this.closed) {return;}
      this.s.sockets.add(this);
      this.onopen?.();
    }, 300 + Math.random() * 500);
  }

  send(raw: string) {
    if (this.closed) {return;}
    const msg = JSON.parse(raw) as ClientMessage;
    if (msg.type === 'PING') {setTimeout(() => this.deliver({ type: 'PONG' }), 100);}
    if (msg.type === 'SUBSCRIBE') {
      // Resume: replay everything the client missed while disconnected.
      this.s.updatesSince(msg.lastSeq).forEach((e) => this.deliver(e));
    }
  }

  deliver(e: ServerEvent) {
    if (!this.closed) {this.onmessage?.({ data: JSON.stringify(e) });}
  }

  serverDrop() {
    this.close();
  }

  close() {
    if (this.closed) {return;}
    this.closed = true;
    this.s.sockets.delete(this);
    setTimeout(() => this.onclose?.(), 0);
  }
}

export const mockDeps: TrackingDeps = {
  async getOrder(orderId) {
    await latency();
    if (Math.random() < REST_FAILURE_RATE) {throw new Error('503 Service Unavailable');}
    return sim(orderId).snapshot();
  },
  async getUpdates(orderId, sinceSeq) {
    await latency();
    if (Math.random() < REST_FAILURE_RATE) {throw new Error('timeout');}
    return sim(orderId).updatesSince(sinceSeq);
  },
  createSocket: (channel) => new MockSocket(channel),
  subscribePush(handler) {
    // In the real app this wraps @react-native-firebase/messaging onMessage + background handler.
    pushHandlers.add(handler);
    return () => {
      pushHandlers.delete(handler);
    };
  },
};

/** GET /orders: the customer's orders, newest first. Live trips keep running while the list is open. */
export async function listOrders(): Promise<OrderSummary[]> {
  await latency();
  return SEEDS.map((s) => sim(s.orderId).summary()).sort((a, b) => Date.parse(b.placedAt) - Date.parse(a.placedAt));
}

export const CUSTOMER_PROFILE = { name: 'Ranjeet', phoneMasked: '+91 98xxxxxx10', address: ADDRESS };

/** Restart every simulated trip (demo replay / tests). */
export function __resetMockBackend() {
  sims.forEach((s) => s.stop());
  sims.clear();
}
