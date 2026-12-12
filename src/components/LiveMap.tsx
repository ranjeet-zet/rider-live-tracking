import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  GestureResponderEvent,
  Image,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { LatLng, RiderLocation } from '../types';
import { clamp } from '../utils/geo';
import { useSafeInsets } from '../hooks/useSafeInsets';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Palette, useTheme } from '../theme';
import { DestinationPin, Icon, IconName } from './icons';

/**
 * Keyless map: OpenStreetMap raster tiles laid out with plain <Image>s and Web Mercator math in JS,
 * under a colour wash that gives the calm grey (or dark-mode) look. Route and markers are SVG.
 * No native map SDK, so no Google Maps key, identical on iOS and Android, and nothing to link.
 *
 * Camera:
 *  - FOLLOW mode (default): frames rider + customer and smoothly zooms in as the rider gets closer.
 *  - Any pan / pinch / zoom by the user switches FOLLOW off; the recenter button turns it back on.
 * Gestures (pan, pinch, double-tap) move one Animated transform; the camera is committed on release,
 * so a drag never re-renders the tiles per frame.
 */

interface Props {
  rider?: RiderLocation;
  destination: LatLng;
  trail: RiderLocation[];
  /** Last update was an offline-queue flush: jump instead of animating through stale points. */
  jump: boolean;
  /** Rider data is old: grey out the marker so we don't pretend it's live. */
  stale: boolean;
  delivered?: boolean;
  /** Single tap on the map (used to collapse the details sheet). */
  onTap?: () => void;
  /** Height of UI floating over the top of the map, kept clear when framing. */
  topOverlay?: number;
}

const TILE = 256;
const MIN_ZOOM = 3;
const MAX_ZOOM = 19;
const MAX_AUTO_ZOOM = 17;
const DELIVERED_ZOOM = 16.5;
const MARKER = 48;
// OSM tile policy: identify the app with a real User-Agent (https://operations.osmfoundation.org/policies/tiles/).
const TILE_HEADERS = { 'User-Agent': 'RiderLiveTracking/0.0.1 (react-native demo)' };
const tileUrl = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

interface Pt {
  x: number;
  y: number;
}
interface Camera {
  zoom: number;
  /** Center in zoom-0 world pixels (world is 256×256 at zoom 0). */
  center: Pt;
}

function project({ lat, lng }: LatLng): Pt {
  const s = Math.sin((clamp(lat, -85, 85) * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * TILE,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE,
  };
}

/** Padding scales with the map height, so the small "strip" map still frames both markers. */
function padding(h: number, topInset = 0) {
  // Right side leaves room for the zoom / recenter buttons.
  return { top: topInset + clamp(h * 0.14, 56, 96), bottom: clamp(h * 0.12, 40, 84), left: 44, right: 76 };
}

function fit(points: LatLng[], w: number, h: number, topInset: number): Camera {
  const ps = points.map(project);
  const minX = Math.min(...ps.map((p) => p.x));
  const maxX = Math.max(...ps.map((p) => p.x));
  const minY = Math.min(...ps.map((p) => p.y));
  const maxY = Math.max(...ps.map((p) => p.y));
  const pad = padding(h, topInset);
  const availW = Math.max(1, w - pad.left - pad.right);
  const availH = Math.max(1, h - pad.top - pad.bottom);
  let zoom = MAX_AUTO_ZOOM;
  if (maxX - minX > 0) {zoom = Math.min(zoom, Math.log2(availW / (maxX - minX)));}
  if (maxY - minY > 0) {zoom = Math.min(zoom, Math.log2(availH / (maxY - minY)));}
  zoom = clamp(Math.floor(zoom * 4) / 4, MIN_ZOOM, MAX_AUTO_ZOOM); // quarter steps: fewer tiny camera moves
  const scale = 2 ** zoom;
  return {
    zoom,
    center: { x: (minX + maxX) / 2 + (pad.right - pad.left) / 2 / scale, y: (minY + maxY) / 2 + (pad.bottom - pad.top) / 2 / scale },
  };
}

function toScreen(world0: Pt, cam: Camera, w: number, h: number): Pt {
  const k = 2 ** cam.zoom;
  return { x: (world0.x - cam.center.x) * k + w / 2, y: (world0.y - cam.center.y) * k + h / 2 };
}

function insidePadded(p: LatLng, cam: Camera, w: number, h: number, topInset: number): boolean {
  const s = toScreen(project(p), cam, w, h);
  const pad = padding(h, topInset);
  return s.x >= pad.left && s.x <= w - pad.right && s.y >= pad.top && s.y <= h - pad.bottom;
}

function touchInfo(e: GestureResponderEvent, origin: Pt) {
  const ts = e.nativeEvent.touches;
  if (ts.length >= 2) {
    const a = ts[0];
    const b = ts[1];
    return {
      n: 2,
      f: { x: (a.pageX + b.pageX) / 2 - origin.x, y: (a.pageY + b.pageY) / 2 - origin.y },
      d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
    };
  }
  const t = ts[0] ?? e.nativeEvent;
  return { n: 1, f: { x: t.pageX - origin.x, y: t.pageY - origin.y }, d: 0 };
}

function LiveMapImpl({ rider, destination, trail, jump, stale, delivered = false, onTap, topOverlay = 0 }: Props) {
  const t = useTheme();
  const styles = useMemo(() => makeStyles(t), [t]);
  const insets = useSafeInsets();
  const topInsetRef = useRef(insets.top + topOverlay);
  topInsetRef.current = insets.top + topOverlay;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<Camera | null>(null);
  const [following, setFollowingState] = useState(true);

  const rootRef = useRef<View>(null);
  const origin = useRef<Pt>({ x: 0, y: 0 });
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const camRef = useRef<Camera | null>(null);
  const followingRef = useRef(true);
  const props = useRef({ rider, destination, delivered, onTap });
  props.current = { rider, destination, delivered, onTap };

  // Gesture / camera transform applied on top of the committed camera.
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const cur = useRef({ s: 1, tx: 0, ty: 0 });
  const camAnim = useRef<Animated.CompositeAnimation | null>(null);
  const pendingReset = useRef(false);
  const afterReset = useRef<(() => void)[]>([]);
  const touching = useRef(false);

  const riderWorld = useRef(new Animated.ValueXY(project(rider ?? destination))).current;
  const pulse = useRef(new Animated.Value(0)).current;

  const setFollowing = useCallback((v: boolean) => {
    followingRef.current = v;
    setFollowingState(v);
  }, []);

  const setTransform = (s: number, x: number, y: number) => {
    cur.current = { s, tx: x, ty: y };
    scale.setValue(s);
    tx.setValue(x);
    ty.setValue(y);
  };

  /** Bake the current transform into the camera; the transform is reset once the new camera has rendered. */
  const commit = useCallback((s: number, x: number, y: number) => {
    const c0 = camRef.current;
    if (!c0 || (s === 1 && x === 0 && y === 0)) {return;}
    const k = 2 ** c0.zoom;
    const next = { zoom: c0.zoom + Math.log2(s), center: { x: c0.center.x - x / s / k, y: c0.center.y - y / s / k } };
    camRef.current = next;
    pendingReset.current = true;
    setCam(next);
  }, []);

  useLayoutEffect(() => {
    if (!pendingReset.current) {return;}
    pendingReset.current = false;
    setTransform(1, 0, 0);
    const queued = afterReset.current;
    afterReset.current = [];
    queued.forEach((fn) => fn());
  }, [cam]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Smooth camera move: animate the transform to where `target` would be, then commit. */
  const animateTo = useCallback(
    (target: Camera, duration = 650) => {
      if (pendingReset.current) {
        afterReset.current.push(() => animateTo(target, duration));
        return;
      }
      const c0 = camRef.current;
      if (!c0) {
        camRef.current = target;
        setCam(target);
        return;
      }
      camAnim.current?.stop();
      const { w, h } = sizeRef.current;
      const s = 2 ** (target.zoom - c0.zoom);
      const k = 2 ** c0.zoom;
      // Screen position (relative to the view center) of the target center in the current camera.
      const qx = (target.center.x - c0.center.x) * k;
      const qy = (target.center.y - c0.center.y) * k;
      const toX = -s * qx;
      const toY = -s * qy;
      if (!w || !h) {return;}
      const cfg = { duration, easing: Easing.inOut(Easing.cubic), useNativeDriver: false };
      const a = Animated.parallel([
        Animated.timing(scale, { ...cfg, toValue: s }),
        Animated.timing(tx, { ...cfg, toValue: toX }),
        Animated.timing(ty, { ...cfg, toValue: toY }),
      ]);
      camAnim.current = a;
      a.start(({ finished }) => {
        if (!finished) {return;}
        camAnim.current = null;
        cur.current = { s, tx: toX, ty: toY };
        commit(s, toX, toY);
      });
    },
    [commit, scale, tx, ty],
  );

  /** Stop any camera animation and read where the transform actually is. */
  const freezeTransform = () => {
    camAnim.current?.stop();
    camAnim.current = null;
    let s = 1;
    let x = 0;
    let y = 0;
    scale.stopAnimation((v) => (s = v));
    tx.stopAnimation((v) => (x = v));
    ty.stopAnimation((v) => (y = v));
    cur.current = { s, tx: x, ty: y };
  };

  const followTarget = useCallback((): Camera | null => {
    const { w, h } = sizeRef.current;
    if (!w || !h) {return null;}
    const { rider: r, destination: d, delivered: done } = props.current;
    if (done) {
      const k = 2 ** DELIVERED_ZOOM;
      const p = project(d);
      const pad = padding(h, topInsetRef.current);
      return { zoom: DELIVERED_ZOOM, center: { x: p.x, y: p.y + (pad.bottom - pad.top) / 2 / k } };
    }
    return fit(r ? [r, d] : [d], w, h, topInsetRef.current);
  }, []);

  const recenter = useCallback(() => {
    setFollowing(true);
    const target = followTarget();
    if (target) {animateTo(target);}
  }, [animateTo, followTarget, setFollowing]);

  const zoomBy = useCallback(
    (delta: number, focal?: Pt) => {
      const c0 = camRef.current;
      const { w, h } = sizeRef.current;
      if (!c0 || !w) {return;}
      setFollowing(false);
      const z1 = clamp(c0.zoom + delta, MIN_ZOOM, MAX_ZOOM);
      const f = focal ?? { x: w / 2, y: h / 2 };
      const k0 = 2 ** c0.zoom;
      const k1 = 2 ** z1;
      // Keep the world point under the focal point fixed on screen.
      const wx = c0.center.x + (f.x - w / 2) / k0;
      const wy = c0.center.y + (f.y - h / 2) / k0;
      animateTo({ zoom: z1, center: { x: wx - (f.x - w / 2) / k1, y: wy - (f.y - h / 2) / k1 } }, 280);
    },
    [animateTo, setFollowing],
  );

  // Layout: first frame jumps to the framing; later size changes (sheet drag) re-frame once settled.
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.w || height !== size.h) {setSize({ w: width, h: height });}
    rootRef.current?.measure((_x, _y, _w, _h, px, py) => {
      origin.current = { x: px, y: py };
    });
  };
  useEffect(() => {
    if (!size.w || !size.h) {return;}
    if (!camRef.current) {
      const target = followTarget();
      if (target) {
        camRef.current = target;
        setCam(target);
      }
      return;
    }
    const id = setTimeout(() => {
      const target = followTarget();
      if (target && followingRef.current && !touching.current) {animateTo(target, 450);}
    }, 160);
    return () => clearTimeout(id);
  }, [size.w, size.h, animateTo, followTarget]);

  // New rider fix: glide the marker, and (in follow mode) keep both points framed, zooming in as they converge.
  useEffect(() => {
    if (!rider) {return;}
    const to = project(rider);
    if (jump) {riderWorld.setValue(to);}
    else {Animated.timing(riderWorld, { toValue: to, duration: 1500, useNativeDriver: false }).start();}

    const c0 = camRef.current;
    const { w, h } = sizeRef.current;
    if (!c0 || !followingRef.current || touching.current || !w) {return;}
    const target = followTarget();
    if (!target) {return;}
    const out =
      !insidePadded(rider, c0, w, h, topInsetRef.current) || !insidePadded(destination, c0, w, h, topInsetRef.current);
    if (out || Math.abs(target.zoom - c0.zoom) >= 0.5) {animateTo(target, 900);}
  }, [rider?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Delivered: fly to the customer's door and go back to follow mode.
  useEffect(() => {
    if (!delivered) {return;}
    recenter();
  }, [delivered, recenter]);

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1800, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  // ---- Gestures: pan, pinch, double-tap ----
  const g = useRef({ s0: 1, tx0: 0, ty0: 0, f0: { x: 0, y: 0 }, d0: 0, n: 0, moved: false, lastTap: 0 }).current;
  const pan = useMemo(() => {
    const rebase = (e: GestureResponderEvent) => {
      const ti = touchInfo(e, origin.current);
      g.n = ti.n;
      g.f0 = ti.f;
      g.d0 = ti.d;
      g.s0 = cur.current.s;
      g.tx0 = cur.current.tx;
      g.ty0 = cur.current.ty;
    };
    const end = (e: GestureResponderEvent) => {
      touching.current = false;
      const { s, tx: x, ty: y } = cur.current;
      commit(s, x, y);
      if (g.moved) {return;}
      const now = Date.now();
      if (now - g.lastTap < 300) {
        g.lastTap = 0;
        const ti = touchInfo(e, origin.current);
        zoomBy(1, ti.f);
      } else {
        g.lastTap = now;
        props.current.onTap?.();
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        touching.current = true;
        freezeTransform();
        g.moved = false;
        rebase(e);
      },
      onPanResponderMove: (e, gs) => {
        const ti = touchInfo(e, origin.current);
        if (ti.n !== g.n) {
          rebase(e);
          return;
        }
        const c0 = camRef.current;
        if (!c0) {return;}
        const { w, h } = sizeRef.current;
        const cx = w / 2;
        const cy = h / 2;
        let k = ti.n >= 2 && g.d0 > 0 ? ti.d / g.d0 : 1;
        const s = clamp(g.s0 * k, 2 ** (MIN_ZOOM - c0.zoom), 2 ** (MAX_ZOOM - c0.zoom));
        k = s / g.s0;
        // Point under the starting focal moves to the current focal, scaled by k around it.
        const x = ti.f.x - cx + k * (cx + g.tx0 - g.f0.x);
        const y = ti.f.y - cy + k * (cy + g.ty0 - g.f0.y);
        setTransform(s, x, y);
        if (!g.moved && (Math.abs(gs.dx) + Math.abs(gs.dy) > 8 || Math.abs(k - 1) > 0.03)) {
          g.moved = true;
          if (followingRef.current) {setFollowing(false);}
        }
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
      onPanResponderTerminationRequest: () => false,
    });
  }, [commit, zoomBy, setFollowing]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Rendering ----
  const tiles = useMemo(() => {
    if (!cam || !size.w) {return [];}
    const tz = clamp(Math.round(cam.zoom), MIN_ZOOM, MAX_ZOOM);
    const n = 2 ** tz;
    const ts = TILE * 2 ** (cam.zoom - tz); // on-screen tile size at fractional zoom
    const k = 2 ** cam.zoom;
    const left = cam.center.x * k - size.w / 2;
    const top = cam.center.y * k - size.h / 2;
    const out: { key: string; uri: string; x: number; y: number; ts: number }[] = [];
    // One extra tile on each side so short drags don't reveal empty edges.
    for (let j = Math.floor(top / ts) - 1; j <= Math.floor((top + size.h) / ts) + 1; j++) {
      if (j < 0 || j >= n) {continue;}
      for (let i = Math.floor(left / ts) - 1; i <= Math.floor((left + size.w) / ts) + 1; i++) {
        const wx = ((i % n) + n) % n;
        out.push({ key: `${tz}/${i}/${j}`, uri: tileUrl(tz, wx, j), x: i * ts - left, y: j * ts - top, ts });
      }
    }
    return out;
  }, [cam, size.w, size.h]);

  // Route in screen space. The SVG canvas is 3× the viewport (offset by w,h) so a pan doesn't clip it.
  const route = useMemo(() => {
    if (!cam || !size.w) {return null;}
    const off = (p: Pt) => `${(p.x + size.w).toFixed(1)},${(p.y + size.h).toFixed(1)}`;
    const pts = trail.map((p) => toScreen(project(p), cam, size.w, size.h));
    const dest = toScreen(project(destination), cam, size.w, size.h);
    const last = pts[pts.length - 1];
    return {
      travelled: pts.length > 1 ? pts.map(off).join(' ') : null,
      start: pts[0] ? { x: pts[0].x + size.w, y: pts[0].y + size.h } : null,
      remaining: last && !delivered ? `${off(last)} ${off(dest)}` : null,
    };
  }, [trail, cam, size.w, size.h, destination, delivered]);

  // Heading from the last two distinct fixes (0° = north), so the scooter faces where it's going.
  const heading = useMemo(() => {
    for (let i = trail.length - 1; i > 0; i--) {
      const a = project(trail[i - 1]);
      const b = project(trail[i]);
      if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-7) {return (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;}
    }
    return 0;
  }, [trail]);

  // Markers live outside the scaled layer (so they don't grow while pinching) but follow its transform:
  // screen = center + t + s * (layerPos - center)
  const cx = size.w / 2;
  const cy = size.h / 2;
  type Num = Animated.AnimatedAddition<number> | number;
  const follow = (layerX: Num, layerY: Num, dx = MARKER / 2, dy = MARKER / 2) => ({
    x: Animated.add(Animated.add(tx, cx - dx), Animated.multiply(scale, Animated.add(layerX, -cx))),
    y: Animated.add(Animated.add(ty, cy - dy), Animated.multiply(scale, Animated.add(layerY, -cy))),
  });

  let pinPos: ReturnType<typeof follow> | null = null;
  let riderPos: ReturnType<typeof follow> | null = null;
  if (cam && size.w) {
    const k = 2 ** cam.zoom;
    const hp = toScreen(project(destination), cam, size.w, size.h);
    pinPos = follow(hp.x, hp.y, PIN_W / 2, PIN_H - 2); // tip of the pin on the address
    riderPos = follow(
      Animated.add(Animated.multiply(riderWorld.x, k), cx - cam.center.x * k),
      Animated.add(Animated.multiply(riderWorld.y, k), cy - cam.center.y * k),
    );
  }

  return (
    <View ref={rootRef} style={[StyleSheet.absoluteFill, styles.map]} onLayout={onLayout} {...pan.panHandlers}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { transform: [{ translateX: tx }, { translateY: ty }, { scale }] }]}
      >
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            source={{ uri: tile.uri, headers: TILE_HEADERS }}
            style={[styles.tile, { left: tile.x, top: tile.y, width: tile.ts + 0.5, height: tile.ts + 0.5 }]}
            fadeDuration={0}
          />
        ))}
        <View style={[styles.wash, { backgroundColor: t.mapWash }]} />
        {route && (
          <Svg
            width={size.w * 3}
            height={size.h * 3}
            style={{ position: 'absolute', left: -size.w, top: -size.h }}
          >
            {route.remaining && (
              <Polyline
                points={route.remaining}
                stroke={t.accent}
                strokeOpacity={0.55}
                strokeWidth={3}
                strokeDasharray="1 8"
                strokeLinecap="round"
                fill="none"
              />
            )}
            {route.travelled && (
              <>
                <Polyline points={route.travelled} stroke={t.card} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                <Polyline points={route.travelled} stroke={t.accent} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
              </>
            )}
            {route.start && (
              <Circle cx={route.start.x} cy={route.start.y} r={6} fill={t.card} stroke={t.accent} strokeWidth={3} />
            )}
          </Svg>
        )}
      </Animated.View>

      {pinPos && (
        <Animated.View
          pointerEvents="none"
          style={[styles.pinBox, { transform: [{ translateX: pinPos.x }, { translateY: pinPos.y }] }]}
        >
          <DestinationPin color={delivered ? t.success : t.accent} done={delivered} />
        </Animated.View>
      )}

      {rider && riderPos && !delivered && (
        <Animated.View
          pointerEvents="none"
          style={[styles.markerBox, { transform: [{ translateX: riderPos.x }, { translateY: riderPos.y }] }]}
        >
          {!stale && (
            <Animated.View
              style={[
                styles.ring,
                {
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
                  transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2] }) }],
                },
              ]}
            />
          )}
          {/* Direction arrow orbiting the marker, pointing where the rider is heading. */}
          <View style={[styles.headingWrap, { transform: [{ rotate: `${heading}deg` }] }]}>
            <View style={[styles.headingArrow, { borderBottomColor: stale ? t.faint : t.accent }]} />
          </View>
          <View style={[styles.rider, { backgroundColor: stale ? t.faint : t.accent }]}>
            <Icon name="moped" size={22} color="#FFFFFF" />
          </View>
        </Animated.View>
      )}

      <View style={styles.controls}>
        {size.h > 360 && (
          <>
            <MapButton icon="plus" a11y="Zoom in" onPress={() => zoomBy(1)} styles={styles} t={t} />
            <MapButton icon="minus" a11y="Zoom out" onPress={() => zoomBy(-1)} styles={styles} t={t} />
          </>
        )}
        <MapButton
          icon="locate"
          a11y={following ? 'Following rider' : 'Recenter on rider'}
          onPress={recenter}
          active={following}
          styles={styles}
          t={t}
        />
      </View>

      <Text style={styles.attribution}>© OpenStreetMap contributors</Text>
    </View>
  );
}

function MapButton({
  icon,
  a11y,
  onPress,
  active,
  styles,
  t,
}: {
  icon: IconName;
  a11y: string;
  onPress: () => void;
  active?: boolean;
  styles: ReturnType<typeof makeStyles>;
  t: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]}
    >
      <Icon name={icon} size={20} color={active === undefined ? t.text : active ? t.accent : t.muted} />
    </Pressable>
  );
}

export const LiveMap = memo(LiveMapImpl);

const PIN_W = 34;
const PIN_H = 42;

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    map: { backgroundColor: t.mapBg, overflow: 'hidden' },
    tile: { position: 'absolute' },
    // Oversized so it still covers the tiles while the layer is panned/zoomed.
    wash: { position: 'absolute', left: '-100%', top: '-100%', width: '300%', height: '300%' },
    markerBox: {
      position: 'absolute',
      left: 0,
      top: 0,
      width: MARKER,
      height: MARKER,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pinBox: { position: 'absolute', left: 0, top: 0, width: PIN_W, height: PIN_H },
    ring: { position: 'absolute', width: MARKER, height: MARKER, borderRadius: MARKER / 2, backgroundColor: t.accent },
    headingWrap: { position: 'absolute', width: MARKER, height: MARKER, alignItems: 'center' },
    headingArrow: {
      width: 0,
      height: 0,
      marginTop: -7,
      borderLeftWidth: 7,
      borderRightWidth: 7,
      borderBottomWidth: 10,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
    },
    rider: {
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 3,
      borderColor: t.card,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: t.shadow,
      shadowOpacity: 0.25,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 6,
    },
    controls: { position: 'absolute', right: 14, bottom: 44, gap: 10 },
    btn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: t.card,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: t.shadow,
      shadowOpacity: 0.14,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 5,
    },
    btnPressed: { opacity: 0.75 },
    attribution: {
      position: 'absolute',
      left: 10,
      bottom: 34,
      fontSize: 9,
      color: t.muted,
      backgroundColor: t.dark ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.75)',
      paddingHorizontal: 4,
      borderRadius: 3,
    },
  });
