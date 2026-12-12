/**
 * Tiny navigator: three tabs + one pushed screen (live tracking).
 * A full navigation library would add native modules; this app only needs push/pop with a slide,
 * Android back handling, and a floating tab bar.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Icon, IconName } from '../components/icons';
import { useStyles } from '../components/ui';
import { useOrders } from '../hooks/useOrders';
import { useSafeInsets } from '../hooks/useSafeInsets';
import { HomeScreen } from '../screens/HomeScreen';
import { LiveTrackingScreen } from '../screens/LiveTrackingScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { Palette } from '../theme';

type Tab = 'home' | 'orders' | 'profile';
const TABS: { key: Tab; icon: IconName; label: string }[] = [
  { key: 'home', icon: 'home', label: 'Home' },
  { key: 'orders', icon: 'box', label: 'Orders' },
  { key: 'profile', icon: 'person', label: 'Profile' },
];

export function AppNavigator({ onReplay }: { onReplay?: () => void }) {
  const [s] = useStyles(makeStyles);
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('home');
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const slide = useRef(new Animated.Value(0)).current;
  const { orders, refresh } = useOrders();

  const open = useCallback(
    (orderId: string) => {
      setOpenOrder(orderId);
      slide.setValue(0);
      Animated.timing(slide, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    },
    [slide],
  );

  const close = useCallback(() => {
    Animated.timing(slide, { toValue: 0, duration: 240, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(
      () => {
        setOpenOrder(null);
        refresh();
      },
    );
  }, [slide, refresh]);

  // Android hardware/gesture back pops the tracking screen, then goes back to Home.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (openOrder) {
        close();
        return true;
      }
      if (tab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [openOrder, tab, close]);

  return (
    <View style={s.root}>
      <Animated.View
        style={[
          s.root,
          {
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.25] }) }],
          },
        ]}
        importantForAccessibility={openOrder ? 'no-hide-descendants' : 'auto'}
      >
        {tab === 'home' && (
          <HomeScreen orders={orders} onOpenOrder={open} onSeeAll={() => setTab('orders')} onProfile={() => setTab('profile')} />
        )}
        {tab === 'orders' && <OrdersScreen orders={orders} onOpenOrder={open} />}
        {tab === 'profile' && <ProfileScreen onReplay={onReplay} />}
        <TabBar tab={tab} onChange={setTab} activeCount={orders?.filter((o) => o.status !== 'DELIVERED').length ?? 0} />
      </Animated.View>

      {openOrder && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, s.dim, { opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 0.25] }) }]}
          />
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              s.screen,
              { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] },
            ]}
          >
            <LiveTrackingScreen key={openOrder} orderId={openOrder} onBack={close} onReplay={onReplay} />
          </Animated.View>
        </>
      )}
    </View>
  );
}

/** Floating black pill tab bar from the design. */
function TabBar({ tab, onChange, activeCount }: { tab: Tab; onChange: (t: Tab) => void; activeCount: number }) {
  const [s, t] = useStyles(makeStyles);
  const insets = useSafeInsets();
  return (
    <View style={[s.tabWrap, { bottom: Math.max(16, insets.bottom + 6) }]} pointerEvents="box-none">
      <View style={s.tabBar} accessibilityRole="tablist">
        {TABS.map((x) => {
          const on = x.key === tab;
          return (
            <Pressable
              key={x.key}
              onPress={() => onChange(x.key)}
              style={[s.tab, on && s.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={x.label}
            >
              <Icon name={x.icon} size={22} color={on ? t.accent : t.dark ? '#7C828A' : '#9AA0A6'} />
              {on && <Text style={s.tabLabel}>{x.label}</Text>}
              {x.key === 'orders' && activeCount > 0 && !on && <View style={s.tabDot} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    dim: { backgroundColor: '#000' },
    screen: {
      backgroundColor: t.bg,
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 16,
      shadowOffset: { width: -4, height: 0 },
      elevation: 24,
    },
    tabWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
    tabBar: {
      flexDirection: 'row',
      gap: 6,
      padding: 7,
      borderRadius: 34,
      backgroundColor: t.dark ? '#22252B' : '#111216',
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 12,
    },
    tab: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 50,
      minWidth: 50,
      paddingHorizontal: 14,
      borderRadius: 25,
      justifyContent: 'center',
    },
    tabOn: { backgroundColor: t.dark ? '#33363D' : '#26282D' },
    tabLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
    tabDot: { position: 'absolute', top: 12, right: 12, width: 7, height: 7, borderRadius: 4, backgroundColor: t.accent },
  });
