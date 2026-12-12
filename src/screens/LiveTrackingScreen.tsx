import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, Share, StyleSheet, Text, Vibration, View } from 'react-native';

import { Icon } from '../components/icons';
import { LiveMap } from '../components/LiveMap';
import { MapSheetLayout } from '../components/MapSheetLayout';
import { ProgressSteps } from '../components/ProgressSteps';
import {
  AnimatedSwap,
  Avatar,
  Card,
  Confetti,
  InkButton,
  KeyValue,
  OrderCard,
  Plate,
  RoundButton,
  SectionTitle,
  Skeleton,
  useStyles,
} from '../components/ui';
import { useDataWarehouse } from '../hooks/useDataWarehouse';
import { formatAgo, useNow } from '../hooks/useNow';
import { useSafeInsets } from '../hooks/useSafeInsets';
import { TrackingState } from '../hooks/trackingReducer';
import { Palette } from '../theme';
import { OrderSnapshot, RiderDetails, RiderLocation, VehicleType } from '../types';
import { clamp, distanceKm, pathKm } from '../utils/geo';
import {
  etaHeadline,
  etaShort,
  formatClock,
  formatDistance,
  formatDuration,
  formatRupees,
  STATUS_LABEL,
  STATUS_STEP,
} from './trackingCopy';

/** Rider point older than this is "stale": we stop presenting it as live. */
const STALE_AFTER_MS = 30_000; // ~6 missed fixes at a 5s rider ping
/** Height of the floating back button + trip card, kept clear when the map frames the route. */
const TOP_OVERLAY = 108;

const VEHICLE_LABEL: Record<VehicleType, string> = {
  BIKE: 'Bike',
  EV_SCOOTER: 'EV scooter',
  CYCLE: 'Cycle',
};

interface ScreenProps {
  orderId: string;
  onBack?: () => void;
  /** Dev only: restart the mock trips so a reviewer can watch the whole flow again. */
  onReplay?: () => void;
}

export function LiveTrackingScreen({ orderId, onBack, onReplay }: ScreenProps) {
  const state = useDataWarehouse(orderId);
  const now = useNow(1000);

  if (!state.snapshot) {
    return <TrackingSkeleton onBack={onBack} error={state.loading ? undefined : state.error} />;
  }
  if (state.status === 'OUT_FOR_DELIVERY' || state.status === 'DELIVERED') {
    return <TrackingView state={state} snapshot={state.snapshot} now={now} onBack={onBack} onReplay={onReplay} />;
  }
  return <BeforeDispatch state={state} snapshot={state.snapshot} now={now} onBack={onBack} />;
}

// ---------------------------------------------------------------------------------------------
// Out for delivery + delivered: one screen. Map on top, draggable details sheet below.
// ---------------------------------------------------------------------------------------------

function TrackingView({
  state,
  snapshot,
  now,
  onBack,
  onReplay,
}: {
  state: TrackingState;
  snapshot: OrderSnapshot;
  now: number;
  onBack?: () => void;
  onReplay?: () => void;
}) {
  const [s, t] = useStyles(makeStyles);
  const insets = useSafeInsets();
  const { location, trail, link, lastUpdateWasBatch, estimatedArrival } = state;
  const delivered = state.status === 'DELIVERED';
  const [expanded, setExpanded] = useState(delivered);
  const [liveDeliveredAt, setLiveDeliveredAt] = useState<number>();
  const [celebrate, setCelebrate] = useState(false);
  const deliveredOnOpen = useRef(delivered);

  // First point we saw = trip start, used for "how much of the trip is done".
  const firstLoc = useRef<RiderLocation>();
  if (!firstLoc.current && trail.length) {firstLoc.current = trail[0];}

  useEffect(() => {
    if (!delivered) {return;}
    setLiveDeliveredAt((x) => x ?? Date.now());
    setExpanded(true); // show the summary + rating right away
    if (!deliveredOnOpen.current) {
      // It happened while the customer was watching: celebrate.
      setCelebrate(true);
      Vibration.vibrate(Platform.OS === 'android' ? [0, 35, 80, 50] : 400);
    }
  }, [delivered]);

  const deliveredAt = snapshot.deliveredAt ? Date.parse(snapshot.deliveredAt) : liveDeliveredAt;
  const riderAgeMs = location ? now - location.ts : Infinity;
  const stale = !delivered && riderAgeMs > STALE_AFTER_MS;
  const distLeft = location ? distanceKm(location, snapshot.destination) : undefined;
  const tripKm = firstLoc.current ? distanceKm(firstLoc.current, snapshot.destination) : undefined;
  const progress = delivered ? 1 : distLeft !== undefined && tripKm ? clamp(1 - distLeft / tripKm, 0, 1) : 0;
  const travelledKm = useMemo(() => snapshot.tripDistanceKm ?? pathKm(trail), [snapshot.tripDistanceKm, trail]);
  const tookMs = deliveredAt && snapshot.pickedAt ? deliveredAt - Date.parse(snapshot.pickedAt) : undefined;
  const collapse = useCallback(() => setExpanded(false), []);
  const rider = snapshot.rider;
  const firstName = rider?.name.split(' ')[0] ?? 'rider';

  const share = () =>
    Share.share({
      message: delivered
        ? `My order #${snapshot.orderId} was delivered${deliveredAt ? ` at ${formatClock(deliveredAt)}` : ''}.`
        : `My order #${snapshot.orderId} is on the way with ${rider?.name ?? 'the rider'}. ${etaHeadline(
            distLeft,
            estimatedArrival,
            now,
          )}${estimatedArrival ? ` (ETA ${formatClock(estimatedArrival)})` : ''}.`,
    }).catch(() => undefined);

  const map = (
    <LiveMap
      rider={location}
      destination={snapshot.destination}
      trail={trail}
      jump={lastUpdateWasBatch}
      stale={stale}
      delivered={delivered}
      onTap={expanded ? collapse : undefined}
      topOverlay={TOP_OVERLAY}
    />
  );

  const overlay = (
    <View style={[s.overlay, { top: insets.top + 8 }]} pointerEvents="box-none">
      {onBack && <RoundButton icon="back" a11y="Back" onPress={onBack} filled style={s.backBtn} />}
      <TripCard
        delivered={delivered}
        values={
          delivered
            ? [
                travelledKm ? formatDistance(travelledKm) : '—',
                tookMs ? formatDuration(tookMs) : '—',
                deliveredAt ? formatClock(deliveredAt) : '—',
              ]
            : [
                distLeft !== undefined ? formatDistance(distLeft) : '—',
                etaShort(estimatedArrival, now),
                estimatedArrival ? formatClock(estimatedArrival) : '—',
              ]
        }
        progress={progress}
        status={
          <LinkStatus link={link} stale={stale} riderAgeMs={riderAgeMs} hasLocation={!!location} delivered={delivered} />
        }
      />
    </View>
  );

  const header = (
    <View>
      <OrderCard
        eyebrow={`Order #${snapshot.orderId}${snapshot.order.itemsLabel ? ` · ${snapshot.order.itemsLabel}` : ''}`}
        title={
          <AnimatedSwap text={delivered ? 'Delivered!' : etaHeadline(distLeft, estimatedArrival, now)} style={s.cardTitle} />
        }
        statusLabel={delivered ? 'Received' : stale ? 'Rider offline' : STATUS_LABEL.OUT_FOR_DELIVERY}
        statusIcon={delivered ? 'check' : 'moped'}
        sideLabel={delivered ? 'Delivered at' : 'Arrival'}
        sideValue={
          delivered
            ? deliveredAt
              ? formatClock(deliveredAt)
              : '—'
            : estimatedArrival
              ? formatClock(estimatedArrival)
              : '—'
        }
        done={delivered}
      />
      {rider && <RiderRow rider={rider} delivered={delivered} />}
      {!delivered && snapshot.order.isCod && snapshot.order.codAmount !== undefined && (
        <View style={s.codStrip}>
          <Icon name="rupee" size={16} color={t.amber} />
          <Text style={s.codText}>
            Cash on delivery · keep <Text style={s.codAmount}>{formatRupees(snapshot.order.codAmount)}</Text> ready
          </Text>
        </View>
      )}
    </View>
  );

  const footer = delivered ? (
    <View style={s.footerRow}>
      <InkButton
        label={onBack ? 'Back to orders' : 'Done'}
        icon="check"
        onPress={() => (onBack ? onBack() : collapse())}
        style={s.flex}
      />
      <RoundButton icon="share" a11y="Share" onPress={share} />
    </View>
  ) : (
    <View style={s.footerRow}>
      {rider && (
        <InkButton
          label={`Call ${firstName}`}
          icon="phone"
          a11y={`Call ${rider.name}`}
          // Dial the masking bridge, never the rider's real number.
          onPress={() => Linking.openURL(`tel:${rider.callRef}`)}
          style={s.flex}
        />
      )}
      <RoundButton icon="share" a11y="Share live status" onPress={share} />
    </View>
  );

  return (
    <View style={s.flex}>
      <MapSheetLayout
        map={map}
        overlay={overlay}
        header={header}
        footer={footer}
        expanded={expanded}
        onExpandedChange={setExpanded}
      >
        {delivered && rider && <RatingCard riderName={firstName} />}

        <SectionTitle title="Order details" />
        <Card>
          <View style={s.productRow}>
            <Image source={{ uri: snapshot.order.imageUrl }} style={s.productImg} accessibilityIgnoresInvertColors />
            <View style={s.flex}>
              <Text numberOfLines={2} style={s.product}>
                {snapshot.order.productName}
              </Text>
              {snapshot.order.amount !== undefined && (
                <Text style={s.muted}>
                  {snapshot.order.itemsLabel ?? '1 item'} · {formatRupees(snapshot.order.amount)}
                </Text>
              )}
            </View>
          </View>
          <KeyValue label="Order ID" value={`#${snapshot.orderId}`} />
          {snapshot.storeName && <KeyValue label="From" value={snapshot.storeName} />}
          <KeyValue
            label="Deliver to"
            value={
              snapshot.deliveryAddress
                ? `${snapshot.deliveryAddress.label} · ${snapshot.deliveryAddress.line}`
                : `${snapshot.destination.lat.toFixed(4)}, ${snapshot.destination.lng.toFixed(4)}`
            }
          />
          <KeyValue
            label="Payment"
            value={
              snapshot.order.isCod
                ? `${delivered ? 'Paid in cash' : 'Cash on delivery'}${
                    snapshot.order.codAmount !== undefined ? ` · ${formatRupees(snapshot.order.codAmount)}` : ''
                  }`
                : 'Paid online'
            }
          />
          {snapshot.placedAt && <KeyValue label="Placed" value={formatClock(snapshot.placedAt)} />}
          {snapshot.pickedAt && <KeyValue label="Picked up" value={formatClock(snapshot.pickedAt)} />}
          {delivered ? (
            <KeyValue label="Delivered in" value={tookMs ? formatDuration(tookMs) : '—'} last />
          ) : (
            <KeyValue
              label="Rider speed"
              value={location?.speedKmph !== undefined && !stale ? `${Math.round(location.speedKmph)} km/h` : '—'}
              last
            />
          )}
        </Card>

        {!delivered && (
          <View style={s.note}>
            <Icon name="lock" size={16} color={t.muted} />
            <Text style={s.noteText}>
              “Calls go through a masked line, so your number and the rider's stay private. Share your OTP only at the
              door.”
            </Text>
          </View>
        )}

        <SectionTitle title="Progress" />
        <Card>
          <ProgressSteps active={STATUS_STEP.OUT_FOR_DELIVERY} partial={progress} complete={delivered} />
        </Card>

        {onReplay && (
          <Pressable onPress={onReplay} style={s.replay} accessibilityRole="button">
            <Icon name="replay" size={16} color={t.muted} />
            <Text style={s.replayText}>Replay demo trips</Text>
          </Pressable>
        )}
      </MapSheetLayout>
      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}
    </View>
  );
}

/** Floating card from the design: distance | time | clock, and a progress line ending in an arrow. */
function TripCard({
  values,
  progress,
  status,
  delivered,
}: {
  values: [string, string, string];
  progress: number;
  status: React.ReactNode;
  delivered: boolean;
}) {
  const [s, t] = useStyles(makeStyles);
  const labels = delivered ? ['Distance', 'Delivered in', 'At'] : ['Away', 'Time left', 'Arrival'];
  const pct = `${Math.max(4, progress * 100)}%` as const;
  const fill = delivered ? t.success : t.accent;
  return (
    <View style={s.tripCard} accessible accessibilityLabel={labels.map((l, i) => `${l} ${values[i]}`).join(', ')}>
      <View style={s.tripRow}>
        {values.map((v, i) => (
          <View key={labels[i]} style={[s.tripCell, i === 1 && s.tripCellMid, i === 2 && s.tripCellEnd]}>
            <AnimatedSwap text={v} style={s.tripValue} />
            <Text style={s.tripLabel}>{labels[i]}</Text>
          </View>
        ))}
      </View>
      <View style={s.track}>
        <View style={[s.trackFill, { width: pct, backgroundColor: fill }]} />
        <View style={[s.trackHead, { left: pct, borderLeftColor: fill }]} />
      </View>
      {status}
    </View>
  );
}

/**
 * Honest connection messaging. Two different problems, two different messages:
 *  - the CUSTOMER's link is bad (we're polling / offline)
 *  - the RIDER's phone hasn't sent a point in a while (we're connected, but data is old)
 */
function LinkStatus({
  link,
  stale,
  riderAgeMs,
  hasLocation,
  delivered,
}: {
  link: TrackingState['link'];
  stale: boolean;
  riderAgeMs: number;
  hasLocation: boolean;
  delivered: boolean;
}) {
  const [s, t] = useStyles(makeStyles);
  let text: string;
  let color = t.success;

  if (delivered) {
    text = 'Delivered · trip complete';
  } else if (link === 'OFFLINE') {
    text = "You're offline · showing last known location";
    color = t.bad;
  } else if (!hasLocation) {
    text = 'Waiting for rider location…';
    color = t.warn;
  } else if (stale) {
    text = `Rider's network is weak · updated ${formatAgo(riderAgeMs)}`;
    color = t.warn;
  } else if (link === 'DEGRADED') {
    text = 'Reconnecting… updates may be a few seconds late';
    color = t.warn;
  } else if (link === 'CONNECTING') {
    text = 'Connecting…';
    color = t.warn;
  } else {
    text = `Live · updated ${formatAgo(riderAgeMs)}`;
  }

  return (
    <View style={s.linkRow} accessibilityLiveRegion="polite">
      <View style={[s.linkDot, { backgroundColor: color }]} />
      <Text style={[s.linkText, color !== t.success && { color }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function RiderRow({ rider, delivered }: { rider: RiderDetails; delivered: boolean }) {
  const [s, t] = useStyles(makeStyles);
  return (
    <View style={s.riderRow}>
      <View>
        <Avatar name={rider.name} size={48} />
        <View style={s.riderBadge}>
          <Icon name="moped" size={14} color={t.accent} />
        </View>
      </View>
      <View style={s.flex}>
        <Text style={s.small}>{delivered ? 'Delivered by' : 'Your delivery partner'}</Text>
        <Text style={s.h3}>{rider.name}</Text>
        <View style={s.vehicleRow}>
          <Text style={s.muted}>{VEHICLE_LABEL[rider.vehicleType]}</Text>
          {rider.vehicleNumber && <Plate number={rider.vehicleNumber} ev={rider.vehicleType === 'EV_SCOOTER'} />}
        </View>
      </View>
    </View>
  );
}

function RatingCard({ riderName }: { riderName: string }) {
  const [s, t] = useStyles(makeStyles);
  const [stars, setStars] = useState(0);
  return (
    <View style={s.rating}>
      <Text style={s.h3}>{stars ? 'Thanks for the feedback!' : `How was your delivery with ${riderName}?`}</Text>
      <View style={s.starsRow}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => setStars(n)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
            accessibilityState={{ selected: stars >= n }}
          >
            <Icon name="star" size={36} color={stars >= n ? '#F5B400' : t.starOff} />
          </Pressable>
        ))}
      </View>
      {stars > 0 && (
        <Text style={s.muted}>
          {stars >= 4 ? `Great! We'll let ${riderName} know.` : "Sorry about that. We'll look into it."}
        </Text>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Before the rider leaves the store: no live map yet. Switches to the map automatically.
// ---------------------------------------------------------------------------------------------

function BeforeDispatch({
  state,
  snapshot,
  now,
  onBack,
}: {
  state: TrackingState;
  snapshot: OrderSnapshot;
  now: number;
  onBack?: () => void;
}) {
  const [s] = useStyles(makeStyles);
  const insets = useSafeInsets();
  const picked = state.status === 'PICKED';
  const eta = state.estimatedArrival;
  return (
    <View style={[s.pre, { paddingTop: insets.top + 8 }]}>
      {onBack && <RoundButton icon="back" a11y="Back" onPress={onBack} style={s.preBack} />}
      <OrderCard
        eyebrow={`Order #${snapshot.orderId}${snapshot.order.itemsLabel ? ` · ${snapshot.order.itemsLabel}` : ''}`}
        title={<AnimatedSwap text={picked ? 'Leaving the store' : 'Preparing your order'} style={s.cardTitle} />}
        statusLabel={STATUS_LABEL[state.status ?? 'NOT_READY']}
        statusIcon="box"
        sideLabel="Arriving by"
        sideValue={eta ? `${formatClock(eta)} · ${etaShort(eta, now)}` : '—'}
      />
      <Card style={s.preCard}>
        <ProgressSteps active={STATUS_STEP[state.status ?? 'NOT_READY']} />
      </Card>
      {snapshot.rider && picked && <RiderRow rider={snapshot.rider} delivered={false} />}
      <Text style={[s.muted, s.preHint]}>
        {picked
          ? `${snapshot.rider?.name.split(' ')[0] ?? 'Your rider'} has your order and is about to leave ${
              snapshot.storeName ?? 'the store'
            }. Live tracking starts as soon as they're on the road.`
          : "We're packing your order. You'll see the rider here once it's picked up."}
      </Text>
    </View>
  );
}

function TrackingSkeleton({ onBack, error }: { onBack?: () => void; error?: string }) {
  const [s, t] = useStyles(makeStyles);
  const insets = useSafeInsets();
  return (
    <View style={[s.flex, { backgroundColor: t.mapBg }]}>
      <View style={[s.overlay, { top: insets.top + 8 }]}>
        {onBack && <RoundButton icon="back" a11y="Back" onPress={onBack} filled style={s.backBtn} />}
        <View style={s.tripCard}>
          <View style={s.tripRow}>
            <Skeleton style={s.skVal} />
            <Skeleton style={s.skVal} />
            <Skeleton style={s.skVal} />
          </View>
          <Skeleton style={s.skBar} />
        </View>
      </View>
      <View style={s.skSheet}>
        <Skeleton style={s.skCard} />
        <View style={s.skRiderRow}>
          <Skeleton style={s.skAvatar} />
          <View style={s.flex}>
            <Skeleton style={s.skLine} />
            <Skeleton style={[s.skLine, s.skShort]} />
          </View>
        </View>
        <Text style={[s.muted, s.skText]}>
          {error ? `Couldn't reach the server, retrying… (${error})` : 'Finding your rider…'}
        </Text>
      </View>
    </View>
  );
}

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    muted: { fontSize: 13, color: t.muted, marginTop: 2 },
    small: { fontSize: 11, color: t.muted },
    h3: { fontSize: 16, fontWeight: '700', color: t.text },
    cardTitle: { fontSize: 23, fontWeight: '800', color: t.text, letterSpacing: -0.4 },

    overlay: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    backBtn: { width: 48, height: 48, borderRadius: 24 },
    tripCard: {
      flex: 1,
      backgroundColor: t.card,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 10,
      shadowColor: t.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    tripRow: { flexDirection: 'row', justifyContent: 'space-between' },
    tripCell: { flex: 1 },
    tripCellMid: { alignItems: 'center' },
    tripCellEnd: { alignItems: 'flex-end' },
    tripValue: { fontSize: 16, fontWeight: '800', color: t.text },
    tripLabel: { fontSize: 10, color: t.muted, marginTop: 1 },
    track: { height: 3, borderRadius: 2, backgroundColor: t.line, marginTop: 10, marginRight: 8 },
    trackFill: { height: 3, borderRadius: 2 },
    trackHead: {
      position: 'absolute',
      top: -5,
      width: 0,
      height: 0,
      borderTopWidth: 6.5,
      borderBottomWidth: 6.5,
      borderLeftWidth: 10,
      borderTopColor: 'transparent',
      borderBottomColor: 'transparent',
      marginLeft: -2,
    },
    linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 9 },
    linkDot: { width: 7, height: 7, borderRadius: 4 },
    linkText: { flex: 1, fontSize: 11, fontWeight: '600', color: t.muted },

    riderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 12,
      padding: 12,
      borderRadius: 18,
      backgroundColor: t.surface,
    },
    riderBadge: {
      position: 'absolute',
      right: -4,
      bottom: -4,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: t.card,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.line,
    },
    vehicleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
    codStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: t.amberTint,
    },
    codText: { flex: 1, fontSize: 13, color: t.amber, fontWeight: '600' },
    codAmount: { fontWeight: '800' },
    footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },

    productRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12 },
    productImg: { width: 56, height: 56, borderRadius: 12, backgroundColor: t.surface },
    product: { fontSize: 14, fontWeight: '700', color: t.text },
    note: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 14,
      padding: 14,
      borderRadius: 16,
      backgroundColor: t.surface,
      alignItems: 'flex-start',
    },
    noteText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: t.muted, fontStyle: 'italic' },
    rating: { marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: t.successTint },
    starsRow: { flexDirection: 'row', gap: 8, marginVertical: 8 },
    replay: {
      marginTop: 22,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: t.line,
    },
    replayText: { fontSize: 13, fontWeight: '600', color: t.muted },

    pre: { flex: 1, paddingHorizontal: 18, backgroundColor: t.bg },
    preBack: { marginBottom: 14 },
    preCard: { marginTop: 14 },
    preHint: { marginTop: 16, lineHeight: 19 },

    skVal: { width: 64, height: 18 },
    skBar: { height: 4, marginTop: 14, borderRadius: 2 },
    skSheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      padding: 18,
      paddingBottom: 40,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: t.bg,
    },
    skCard: { height: 128, borderRadius: 22 },
    skRiderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
    skAvatar: { width: 48, height: 48, borderRadius: 24 },
    skLine: { height: 14, marginBottom: 8 },
    skShort: { width: '50%' },
    skText: { marginTop: 14, textAlign: 'center' },
  });
