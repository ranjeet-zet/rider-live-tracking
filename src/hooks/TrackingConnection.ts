/**
 * Transport manager for one order. Plain TypeScript (no React) so it can be unit tested.
 *
 *   Level 1  WebSocket  `order/{id}`   live updates, heartbeat ping/pong, resume via lastSeq
 *   Level 2  HTTP poll  GET updates    used only while the socket is down
 *   Level 3  Push (FCM) data message   status changes, works even when the app is backgrounded
 *
 * The socket is reconnected with exponential backoff + full jitter, so thousands of customers
 * don't all reconnect at the same moment after a server blip.
 */
import { LinkState, OrderStatus, ServerEvent, SocketLike, TrackingDeps, Transport } from '../types';
import type { TrackingAction } from './trackingReducer';

export interface TrackingConfig {
  heartbeatMs: number;
  pongTimeoutMs: number;
  pollMs: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
}

export const DEFAULT_CONFIG: TrackingConfig = {
  heartbeatMs: 15_000,
  pongTimeoutMs: 10_000, // a socket can look "open" on bad mobile data while being dead
  pollMs: 5_000,
  backoffBaseMs: 1_000,
  backoffMaxMs: 30_000,
};

type Timer = ReturnType<typeof setTimeout>;

export class TrackingConnection {
  private socket: SocketLike | null = null;
  private socketOpen = false;
  private reconnectAttempt = 0;
  private reconnectTimer: Timer | null = null;
  private heartbeatTimer: Timer | null = null;
  private pongTimer: Timer | null = null;
  private pollTimer: Timer | null = null;
  private snapshotRetryTimer: Timer | null = null;
  private unsubscribePush: (() => void) | null = null;

  private lastSeq = 0;
  private status: OrderStatus | undefined;
  private online = true;
  private foreground = true;
  private stopped = false;

  constructor(
    private readonly orderId: string,
    private readonly deps: TrackingDeps,
    private readonly dispatch: (a: TrackingAction) => void,
    private readonly config: TrackingConfig = DEFAULT_CONFIG,
  ) {}

  // ---------- lifecycle ----------

  start() {
    this.stopped = false;
    this.unsubscribePush = this.deps.subscribePush((e) => {
      if ('orderId' in e && e.orderId !== this.orderId) {return;}
      this.handleEvents([e]);
    });
    this.loadSnapshot(0);
  }

  stop() {
    this.stopped = true;
    this.unsubscribePush?.();
    this.unsubscribePush = null;
    this.teardownLive();
    this.clear('snapshotRetryTimer');
  }

  /** App went to background: drop socket + polling to save battery/data. Push still works. */
  pause() {
    this.foreground = false;
    this.teardownLive();
  }

  /** App came back: refresh the snapshot (we may have missed a lot) and go live again. */
  resume() {
    this.foreground = true;
    this.reconnectAttempt = 0;
    this.loadSnapshot(0);
  }

  setOnline(online: boolean) {
    if (online === this.online) {return;}
    this.online = online;
    if (!online) {
      this.teardownLive();
      this.setTransport('NONE', 'OFFLINE');
    } else {
      // Network is back: don't wait for the backoff timer, reconnect right away.
      this.reconnectAttempt = 0;
      this.goLive();
    }
  }

  // ---------- snapshot ----------

  private async loadSnapshot(attempt: number) {
    this.clear('snapshotRetryTimer');
    try {
      const snapshot = await this.deps.getOrder(this.orderId);
      if (this.stopped) {return;}
      this.lastSeq = Math.max(this.lastSeq, snapshot.lastLocation?.seq ?? 0);
      this.status = snapshot.status;
      this.dispatch({ type: 'SNAPSHOT', snapshot });
      this.goLive();
    } catch (err) {
      if (this.stopped) {return;}
      this.dispatch({ type: 'ERROR', error: (err as Error).message });
      this.snapshotRetryTimer = setTimeout(() => this.loadSnapshot(attempt + 1), this.backoff(attempt));
    }
  }

  // ---------- live updates ----------

  /** Live tracking only makes sense while the order is out for delivery. */
  private shouldBeLive() {
    return !this.stopped && this.online && this.foreground && this.status === 'OUT_FOR_DELIVERY';
  }

  private goLive() {
    if (!this.shouldBeLive()) {
      this.teardownLive();
      return;
    }
    if (!this.socket) {this.connectSocket();}
  }

  private connectSocket() {
    this.clear('reconnectTimer');
    const ws = this.deps.createSocket(`order/${this.orderId}`);
    this.socket = ws;
    if (!this.socketOpen) {this.setTransport(this.pollTimer ? 'POLLING' : 'NONE', this.pollTimer ? 'DEGRADED' : 'CONNECTING');}

    ws.onopen = () => {
      if (ws !== this.socket) {return;}
      this.socketOpen = true;
      this.reconnectAttempt = 0;
      this.stopPolling();
      this.setTransport('WEBSOCKET', 'LIVE');
      // Resume from where we were: server replays anything with seq > lastSeq.
      ws.send(JSON.stringify({ type: 'SUBSCRIBE', orderId: this.orderId, lastSeq: this.lastSeq }));
      this.scheduleHeartbeat();
    };

    ws.onmessage = (ev) => {
      if (ws !== this.socket) {return;}
      this.clear('pongTimer'); // any message proves the connection is alive
      let event: ServerEvent;
      try {
        event = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.handleEvents([event]);
    };

    ws.onerror = () => {
      /* onclose always follows; handled there */
    };

    ws.onclose = () => {
      if (ws !== this.socket) {return;} // stale socket we already replaced
      this.onSocketLost();
    };
  }

  private onSocketLost() {
    this.socket = null;
    this.socketOpen = false;
    this.clear('heartbeatTimer');
    this.clear('pongTimer');
    if (!this.shouldBeLive()) {return;}

    // Level 2: keep the screen moving via HTTP while we try to get the socket back.
    this.startPolling();
    this.setTransport('POLLING', 'DEGRADED');

    const delay = this.backoff(this.reconnectAttempt++);
    this.reconnectTimer = setTimeout(() => this.goLive(), delay);
  }

  private scheduleHeartbeat() {
    this.clear('heartbeatTimer');
    this.heartbeatTimer = setTimeout(() => {
      if (!this.socket || !this.socketOpen) {return;}
      this.socket.send(JSON.stringify({ type: 'PING' }));
      this.pongTimer = setTimeout(() => {
        // No PONG (or any message) in time: treat as dead and reconnect.
        const dead = this.socket;
        this.socket = null;
        dead?.close();
        this.onSocketLost();
      }, this.config.pongTimeoutMs);
      this.scheduleHeartbeat();
    }, this.config.heartbeatMs);
  }

  private startPolling() {
    if (this.pollTimer) {return;}
    const tick = async () => {
      try {
        const events = await this.deps.getUpdates(this.orderId, this.lastSeq);
        if (this.pollTimer) {this.handleEvents(events);}
      } catch {
        /* next tick will retry */
      }
      if (this.pollTimer) {this.pollTimer = setTimeout(tick, this.config.pollMs);}
    };
    this.pollTimer = setTimeout(tick, 0);
  }

  private stopPolling() {
    this.clear('pollTimer');
  }

  private teardownLive() {
    this.clear('reconnectTimer');
    this.clear('heartbeatTimer');
    this.clear('pongTimer');
    this.stopPolling();
    const s = this.socket;
    this.socket = null;
    this.socketOpen = false;
    s?.close();
  }

  // ---------- events ----------

  private handleEvents(events: ServerEvent[]) {
    for (const e of events) {
      if (e.type === 'LOCATION') {this.lastSeq = Math.max(this.lastSeq, e.location.seq);}
      if (e.type === 'LOCATION_BATCH') {e.locations.forEach((l) => (this.lastSeq = Math.max(this.lastSeq, l.seq)));}
      if (e.type === 'STATUS') {this.status = e.status;}
    }
    this.dispatch({ type: 'EVENTS', events, receivedAt: Date.now() });
    // Status may have changed (e.g. DELIVERED via push): open or close live channels accordingly.
    if (this.status === 'DELIVERED') {
      this.teardownLive();
      this.setTransport('NONE', 'ENDED');
    } else if (!this.shouldBeLive()) {this.teardownLive();}
    else if (!this.socket && !this.reconnectTimer) {this.goLive();} // don't skip a pending backoff
  }

  // ---------- helpers ----------

  /** Full jitter: random in [0, min(max, base * 2^attempt)]. */
  private backoff(attempt: number) {
    const cap = Math.min(this.config.backoffMaxMs, this.config.backoffBaseMs * 2 ** attempt);
    return Math.max(250, Math.random() * cap);
  }

  private setTransport(transport: Transport, link: LinkState) {
    this.dispatch({ type: 'TRANSPORT', transport, link });
  }

  private clear(key: 'reconnectTimer' | 'heartbeatTimer' | 'pongTimer' | 'pollTimer' | 'snapshotRetryTimer') {
    const t = this[key];
    if (t) {clearTimeout(t);}
    this[key] = null;
  }
}
