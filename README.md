![Arrivo: your order, arriving live](docs/Arrivo-banner.jpg)

# Arrivo: your order, arriving live

**A customer live-tracking app in bare React Native CLI 0.76 and TypeScript.**

Arrivo is a customer app for "watch your rider coming to you". It covers the order list, live tracking and the delivered state, with a real-time data layer built to survive bad mobile networks. The backend is mocked, so it runs with **no keys and no setup**.

![Screens: home, orders, live tracking, delivered, dark mode](docs/screens.png)

▶ **[Demo on a real Android phone (2 min)](docs/demo-android.mp4)**: home, search, live tracking, rating a delivered order, a packed order waiting at the store, and the Orders tab.

▶ **[Demo on the iOS simulator (2 min 14 s, full trip)](docs/demo.mp4)**: the home screen, sliding into live tracking, the rider's dead zone and back-fill, auto-zoom as the rider arrives, then the delivered state with confetti.

## Product thinking: tracking for a last-mile platform

The person watching this screen is usually a **brand's customer**, not the logistics company's, so these choices aim at fewer failed deliveries and fewer support calls:

- **Fewer failed COD deliveries and returns.** A "keep ₹1,499 ready" reminder stays on screen while the rider is on the way, the ETA rounds up, and "Arriving now" appears only when the rider is within 150 m. Customers who trust the ETA are at the door.
- **Fewer "where is my order?" calls.** The status line says exactly what's wrong (the customer is offline, or the rider's network is weak) instead of a frozen pin. "Share live status" lets someone else take the delivery.
- **Privacy.** The Call button dials a number-masking bridge (`callRef`), so the rider's real number never reaches the app. The UI says so.
- **Built for bad networks.** The tracking keeps working through rider dead zones, socket drops and app backgrounding (details below). Real Indian 4G breaks in exactly these ways.
- **Easy to rebrand per merchant.** Every colour lives in one palette in `theme.ts`, with light and dark mode. Re-skinning this page for a merchant means changing that palette, nothing more.
- **Several orders at once.** Customers of quick-commerce and same-day services often have more than one delivery coming. The home screen and orders tab handle that.

## Run

```bash
npm install
cd ios && bundle install && bundle exec pod install && cd ..   # iOS only
npm start                # Metro
npm run android          # or: npm run ios
npm test                 # unit tests: reducer rules + user-facing copy
npm run typecheck
npm run simulate         # headless run of the data layer against the mock, prints every transition
```

Native dependencies: `react-native-svg` (icons, route, illustrations) and `@react-native-community/netinfo`. Both autolink. The map is pure JS, so there's **no Google Maps key** and no native map SDK. (`react-native-maps` is still in `package.json` but is no longer used.)

## What's in the app

| Screen | Highlights |
|---|---|
| **Home** | Greeting with your address, track-by-ID search, swipeable cards for current deliveries with live ETAs, quick actions, delivery history, and a floating tab bar |
| **Orders** | All / Active / Delivered filters and status pills ("On the way · 2 min") |
| **Live tracking** | Map with a coral route, the start ring, a dotted line for the remaining distance and the destination pin. Rider marker with a direction arrow. Floating trip card (distance, time left, arrival) with a progress arrow. Draggable sheet: the order card, the rider with an Indian number plate, a COD reminder, details, a privacy note and a progress tracker. "Call rider" goes through a masked number. Share live status |
| **Before dispatch** | A "Preparing" or "Leaving the store" card with an ETA. It switches to the live map by itself when the rider sets off |
| **Delivered (same screen)** | Confetti and a vibration (only if you were watching), the sheet opens by itself, the map flies to the door, then a trip summary ("Delivered in 6 min") and a rating card |
| **Profile** | Saved address, settings, and "Restart demo trips" (dev only) |

Polish: dark mode follows the system, skeleton loading, an animated ETA, edge-to-edge layout under a frosted status bar, vector icons throughout (no emoji), and accessibility labels and live regions.

### Map (`src/components/LiveMap.tsx`)
OpenStreetMap tiles are drawn with `<Image>` and Web Mercator math in JS, under a colour wash for the muted look in light and dark mode. The route and markers are drawn with SVG.
- **Gestures**: pinch, pan, double-tap and +/− zoom. During a gesture, the map moves through one `Animated` transform, and the camera is committed on release, so a drag never re-renders the tiles every frame.
- **Auto-focus**: in follow mode the camera frames the rider and the door, and zooms in smoothly as they get closer. Any gesture turns follow mode off, and the ◎ button turns it back on.
- Markers sit outside the scaled layer, so they don't grow while you pinch.

### Bottom sheet (`src/components/MapSheetLayout.tsx`)
Built with `PanResponder` + `Animated`, with no gesture or reanimated dependency. Swiping up shrinks the map to a strip and lets the details scroll. Dragging down from the top of the list collapses it again, and tapping the map does the same.

### Navigation (`src/navigation/AppNavigator.tsx`)
Three tabs plus one pushed screen, with a slide transition and Android back handling. A navigation library would add native modules for something this small.

## Structure

```
src/
  types.ts                       API contracts: OrderSnapshot (GET /orders/:id), OrderSummary (GET /orders), ServerEvent
  mock/mockBackend.ts            fake REST + WebSocket + FCM for 6 orders, with rider dead zone, socket drop, 10% REST failures
  hooks/
    useDataWarehouse.ts          THE hook: one state object from every source, wired to AppState + NetInfo
    TrackingConnection.ts        transport manager (plain TS, testable): WS → polling → push
    trackingReducer.ts           single merge point: dedupe, ordering, status never regresses
    useOrders.ts                 order list for Home / Orders
    useNow.ts, useSafeInsets.tsx clock tick; safe-area insets without a native dependency
  navigation/AppNavigator.tsx    tabs + push/pop
  screens/                       Home, Orders, Profile, LiveTracking (+ trackingCopy.ts: all wording, unit-tested)
  components/                    LiveMap, MapSheetLayout, ProgressSteps, ui (cards, buttons, skeleton, confetti), icons (SVG)
  theme.ts, utils/geo.ts
__tests__/                       reducer rules, ETA / distance / ₹ formatting
docs/                            screenshots + demo video
```

## Data flow

```
GET /orders/12345 ──┐
WebSocket order/12345 ─┤   (Level 1, live)
HTTP poll /updates ────┼──► TrackingConnection ──► trackingReducer ──► useDataWarehouse() ──► Screen
FCM data message ──────┘   (Level 2 only while WS is down; Level 3 always on, works in background)
```

## Decisions worth talking about in the interview

| Problem | What the code does |
|---|---|
| Rider's phone goes offline, then flushes queued points | Server sends `LOCATION_BATCH`. Reducer keeps only `seq > lastSeq`, adds them to the trail, and marks `lastUpdateWasBatch` so the marker **jumps** instead of replaying 30 seconds of movement |
| Out-of-order / duplicate points (socket + poll overlap, replay) | Every point has a rider-assigned `seq` and a rider-clock `ts`. Order by `seq` and drop anything ≤ current |
| Status races (stale poll says PICKED after push said DELIVERED) | `STATUS_RANK`: status only moves forward |
| Socket looks open but is dead (common on mobile data) | App-level PING every 15s. No message within 10s means close and reconnect |
| Reconnect storms after a server blip | Exponential backoff with **full jitter**, capped at 30s. Resets when the network comes back |
| Missed updates while disconnected | `SUBSCRIBE { lastSeq }` on reconnect. Server replays the gap |
| Socket down for a while | HTTP polling every 5s until the socket is back. UI says "Reconnecting…" |
| Rider hasn't sent anything in 30s even though *we're* connected | Grey marker plus "Rider's network is weak · last updated 1 min ago". This is a different message from the customer being offline |
| Customer offline | NetInfo stops all timers and shows "You're offline. Showing last known location" |
| Battery and data on the customer's phone | Backgrounded app: close the socket and stop polling, and rely on FCM. On foreground: refetch the snapshot and reconnect |
| Delivered | FCM/WS `STATUS` closes every live channel |
| Privacy | Call button dials a number-masking bridge (`callRef`), never the rider's real number |

## Swapping in the real backend

```ts
const state = useDataWarehouse(orderId, {
  deps: {
    getOrder: (id) => api.get(`/orders/${id}`),
    getUpdates: (id, since) => api.get(`/orders/${id}/updates?sinceSeq=${since}`),
    createSocket: (ch) => new WebSocket(`wss://track.example.com/${ch}`),
    subscribePush: (h) => messaging().onMessage((m) => h(JSON.parse(m.data!.event as string))),
  },
});
```

Mock orders run in real time (a GPS fix every 2 s at about 22 km/h), so "6 min" means six real minutes:

| Order | State at launch | What happens |
|---|---|---|
| #12345 headphones (COD) | On the way, **2 min** away | The stress-test trip: the rider loses signal for 32 s, then sends the gap as one batch; the customer's socket drops once; delivered at about 2 min |
| #12346 groceries | On the way, **6 min** away | A clean trip |
| #12348 grooming | On the way, **10 min** away | A longer trip from Indiranagar |
| #12347 trimmer | **Packed**, rider at the store | Leaves the store after 2 min, then live tracking starts |
| #12349 charger (COD) | **Preparing** | Packed after 2.5 min, rider leaves after 5 |
| #12340, #12301, #12288, #12270 | **Delivered** | History from today, yesterday and last week |

## Honest copy (`src/screens/trackingCopy.ts`, unit-tested)
- "Arriving now" appears only when the rider is within 150 m, not just because the ETA ran out. When the ETA has passed but the rider isn't there yet, it says "Arriving shortly".
- Minutes round **up**, so "1 min" never shows when 90 seconds are left.
- The status line separates "you're offline" from "the rider's network is weak".
- ₹ amounts use Indian digit grouping (₹1,23,456).

## Platform notes
- iOS 26+ requires the UIScene lifecycle. `AppDelegate.mm` includes a small `SceneDelegate` that attaches React Native's window to the scene, declared in `Info.plist`.
- `Podfile` raises pod deployment targets below 15.1, because Xcode 26+ rejects 11.0.
- OSM's public tile server is fine for a demo. In production, point `tileUrl` at a commercial or self-hosted tile provider.
