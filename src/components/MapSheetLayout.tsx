import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { useSafeInsets } from '../hooks/useSafeInsets';
import { Palette, useTheme } from '../theme';

interface Props {
  /** Rendered behind the sheet; its container shrinks as the sheet goes up. */
  map: ReactNode;
  /** Floating content over the top of the map (back button, trip card). */
  overlay?: ReactNode;
  /** Always visible part of the sheet (the "peek"). */
  header: ReactNode;
  /** Pinned to the bottom of the sheet (primary actions). */
  footer?: ReactNode;
  /** Extra details, revealed by swiping the sheet up. */
  children: ReactNode;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}

const RADIUS = 28;
const HANDLE_H = 22;
/** How much of the first body card peeks out when collapsed, to hint there's more. */
const PEEK = 18;
const SPRING = { damping: 24, stiffness: 230, mass: 0.9, useNativeDriver: false } as const;

/**
 * Map on top, draggable sheet below (no extra native deps: PanResponder + Animated).
 *  - Collapsed: map gets most of the screen, sheet shows the header.
 *  - Expanded: map shrinks to a strip, details scroll.
 * Dragging the sheet down from the top of its scroll content collapses it again.
 */
export function MapSheetLayout({ map, overlay, header, footer, children, expanded, onExpandedChange }: Props) {
  const t = useTheme();
  const styles = useMemo(() => makeStyles(t), [t]);
  const insets = useSafeInsets();
  const [height, setHeight] = useState(0);
  const [headerH, setHeaderH] = useState(0);
  const [footerH, setFooterH] = useState(0);
  const top = useRef(new Animated.Value(0)).current;
  const initialized = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const dragStart = useRef(0);

  const expandedTop = Math.round(Math.max(insets.top + 150, height * 0.27));
  const collapsedTop = headerH
    ? Math.max(expandedTop, Math.round(height - HANDLE_H - headerH - PEEK - footerH))
    : Math.round(height * 0.5);

  // Latest values for the gesture handlers, which are created once.
  const live = useRef({ expandedTop, collapsedTop, expanded, onExpandedChange });
  live.current = { expandedTop, collapsedTop, expanded, onExpandedChange };

  const animateTo = useCallback(
    (exp: boolean, velocity = 0) => {
      const target = exp ? live.current.expandedTop : live.current.collapsedTop;
      Animated.spring(top, { ...SPRING, toValue: target, velocity }).start();
      if (!exp) {scrollRef.current?.scrollTo({ y: 0, animated: true });}
      if (exp !== live.current.expanded) {live.current.onExpandedChange(exp);}
    },
    [top],
  );

  // Follow layout changes and expand/collapse requests from the parent (e.g. "delivered").
  useEffect(() => {
    if (!height) {return;}
    const target = expanded ? expandedTop : collapsedTop;
    if (!initialized.current) {
      initialized.current = true;
      top.setValue(target);
      return;
    }
    Animated.spring(top, { ...SPRING, toValue: target }).start();
  }, [height, expandedTop, collapsedTop, expanded, top]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Capture vertical drags: always when collapsed, and when expanded only if the list is
        // scrolled to the top and the finger moves down (otherwise let the ScrollView scroll).
        onMoveShouldSetPanResponderCapture: (_, g) => {
          if (Math.abs(g.dy) < 6 || Math.abs(g.dy) < Math.abs(g.dx)) {return false;}
          if (!live.current.expanded) {return true;}
          return scrollY.current <= 0 && g.dy > 0;
        },
        onPanResponderGrant: () => {
          top.stopAnimation((v) => {
            dragStart.current = v;
          });
        },
        onPanResponderMove: (_, g) => {
          const { expandedTop: e, collapsedTop: c } = live.current;
          let next = dragStart.current + g.dy;
          if (next < e) {next = e - (e - next) * 0.2;} // rubber band past the ends
          if (next > c) {next = c + (next - c) * 0.2;}
          top.setValue(next);
        },
        onPanResponderRelease: (_, g) => release(g.dy, g.vy),
        onPanResponderTerminate: (_, g) => release(g.dy, g.vy),
        onPanResponderTerminationRequest: () => false,
      }),
    [top], // eslint-disable-line react-hooks/exhaustive-deps
  );

  function release(dy: number, vy: number) {
    const { expandedTop: e, collapsedTop: c } = live.current;
    const pos = dragStart.current + dy;
    const exp = vy < -0.35 ? true : vy > 0.35 ? false : pos < (e + c) / 2;
    animateTo(exp, vy);
  }

  const onScroll = (ev: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = ev.nativeEvent.contentOffset.y;
  };

  return (
    <View style={styles.root} onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}>
      <Animated.View style={[styles.map, { height: Animated.add(top, RADIUS) }]}>{map}</Animated.View>
      <StatusScrim height={insets.top} rgb={t.scrimRgb} />
      {overlay}

      <Animated.View style={[styles.sheet, { top }]} {...pan.panHandlers}>
        <Pressable
          style={styles.handleArea}
          onPress={() => animateTo(!expanded)}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Show map' : 'Show order details'}
        >
          <View style={styles.handle} />
        </Pressable>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          scrollEnabled={expanded}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          <View onLayout={(e) => setHeaderH(Math.round(e.nativeEvent.layout.height))}>{header}</View>
          {children}
        </ScrollView>
        {footer && (
          <View
            style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}
            onLayout={(e) => setFooterH(Math.round(e.nativeEvent.layout.height))}
          >
            {footer}
          </View>
        )}
      </Animated.View>
    </View>
  );
}

/** Frosted strip behind the status bar that fades into the map, so the clock/battery stay readable. */
function StatusScrim({ height, rgb }: { height: number; rgb: string }) {
  if (!height) {return null;}
  return (
    <View pointerEvents="none" style={scrimStyles.scrim}>
      <View style={{ height, backgroundColor: `rgba(${rgb},0.88)` }} />
      {FADE.map((o) => (
        <View key={o} style={[scrimStyles.fade, { backgroundColor: `rgba(${rgb},${o})` }]} />
      ))}
    </View>
  );
}
const FADE = [0.7, 0.5, 0.32, 0.18, 0.08];
const scrimStyles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { height: 4 },
});

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    root: { flex: 1, backgroundColor: t.mapBg },
    map: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
    sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: t.bg,
      borderTopLeftRadius: RADIUS,
      borderTopRightRadius: RADIUS,
      shadowColor: t.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: -4 },
      elevation: 16,
    },
    handleArea: { height: HANDLE_H, alignItems: 'center', justifyContent: 'center' },
    handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: t.handle },
    content: { paddingHorizontal: 18, paddingBottom: 24 },
    footer: {
      paddingHorizontal: 18,
      paddingTop: 10,
      backgroundColor: t.bg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.line,
    },
  });
