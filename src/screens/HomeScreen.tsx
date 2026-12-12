import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { Icon, IconName } from '../components/icons';
import { Avatar, OrderCard, RoundButton, SectionTitle, Skeleton, useStyles } from '../components/ui';
import { useNow } from '../hooks/useNow';
import { useSafeInsets } from '../hooks/useSafeInsets';
import { CUSTOMER_PROFILE } from '../mock/mockBackend';
import { Palette } from '../theme';
import { OrderSummary } from '../types';
import { etaShort, formatDay, STATUS_LABEL } from './trackingCopy';

export const TAB_BAR_SPACE = 110;

export function HomeScreen({
  orders,
  onOpenOrder,
  onSeeAll,
  onProfile,
}: {
  orders?: OrderSummary[];
  onOpenOrder: (orderId: string) => void;
  onSeeAll: () => void;
  onProfile: () => void;
}) {
  const [s, t] = useStyles(makeStyles);
  const insets = useSafeInsets();
  const now = useNow(5000);
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [notFound, setNotFound] = useState(false);

  // Riders already on the road first, soonest arrival first.
  const active = useMemo(
    () =>
      (orders ?? [])
        .filter((o) => o.status !== 'DELIVERED')
        .sort(
          (a, b) =>
            Number(b.status === 'OUT_FOR_DELIVERY') - Number(a.status === 'OUT_FOR_DELIVERY') ||
            Date.parse(a.estimatedArrival ?? '') - Date.parse(b.estimatedArrival ?? ''),
        ),
    [orders],
  );
  const history = useMemo(() => orders?.filter((o) => o.status === 'DELIVERED') ?? [], [orders]);
  const cardW = Math.min(340, width * 0.8);

  const search = () => {
    const id = query.replace(/[^0-9]/g, '');
    const hit = orders?.find((o) => o.orderId === id);
    setNotFound(!hit);
    if (hit) {
      setQuery('');
      onOpenOrder(hit.orderId);
    }
  };

  const actions: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'moped', label: 'Track', onPress: () => active[0] && onOpenOrder(active[0].orderId) },
    { icon: 'box', label: 'Orders', onPress: onSeeAll },
    { icon: 'help', label: 'Support', onPress: () => Linking.openURL('tel:+918047000000') },
    { icon: 'person', label: 'Profile', onPress: onProfile },
  ];

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: TAB_BAR_SPACE + insets.bottom }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={s.pad}>
        <View style={s.header}>
          <Avatar name={CUSTOMER_PROFILE.name} size={46} />
          <View style={s.flex}>
            <Text style={s.hello}>Hi, {CUSTOMER_PROFILE.name}</Text>
            <View style={s.addrRow}>
              <Icon name="pin" size={13} color={t.accent} />
              <Text style={s.addr} numberOfLines={1}>
                {CUSTOMER_PROFILE.address.label} · {CUSTOMER_PROFILE.address.line}
              </Text>
            </View>
          </View>
          <RoundButton icon="bell" a11y={`${active.length} active orders`} onPress={onSeeAll} badge={active.length} />
        </View>

        <View style={s.search}>
          <Icon name="search" size={20} color={t.muted} />
          <TextInput
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setNotFound(false);
            }}
            onSubmitEditing={search}
            placeholder="Track an order by ID, e.g. 12345"
            placeholderTextColor={t.faint}
            keyboardType="number-pad"
            returnKeyType="search"
            style={s.searchInput}
            accessibilityLabel="Track an order by ID"
          />
          {!!query && (
            <Pressable onPress={search} hitSlop={8} accessibilityRole="button" accessibilityLabel="Search">
              <Text style={s.searchGo}>Track</Text>
            </Pressable>
          )}
        </View>
        {notFound && <Text style={s.notFound}>No order #{query} on this account.</Text>}

        <SectionTitle title="Current deliveries" action={active.length ? `${active.length} active` : undefined} />
      </View>

      {!orders ? (
        <View style={[s.pad, s.row]}>
          <Skeleton style={[s.skCard, { width: cardW }]} />
          <Skeleton style={[s.skCard, { width: 40 }]} />
        </View>
      ) : active.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardW + 12}
          decelerationRate="fast"
          contentContainerStyle={s.carousel}
        >
          {active.map((o) => (
            <OrderCard
              key={o.orderId}
              style={{ width: cardW }}
              eyebrow={o.productName}
              title={`#${o.orderId}`}
              statusLabel={STATUS_LABEL[o.status]}
              statusIcon={o.status === 'OUT_FOR_DELIVERY' ? 'moped' : 'box'}
              sideLabel="Arrives in"
              sideValue={etaShort(o.estimatedArrival, now)}
              onPress={() => onOpenOrder(o.orderId)}
            />
          ))}
        </ScrollView>
      ) : (
        <View style={[s.pad]}>
          <View style={s.empty}>
            <Text style={s.emptyText}>No active deliveries right now.</Text>
          </View>
        </View>
      )}

      <View style={s.pad}>
        <SectionTitle title="Quick actions" />
        <View style={s.actions}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={a.onPress}
              style={({ pressed }) => [s.action, pressed && s.pressed]}
              accessibilityRole="button"
              accessibilityLabel={a.label}
            >
              <View style={s.actionIcon}>
                <Icon name={a.icon} size={22} color={t.text} />
              </View>
              <Text style={s.actionLabel}>{a.label}</Text>
            </Pressable>
          ))}
        </View>

        <SectionTitle title="Delivery history" action="See all" onAction={onSeeAll} />
        {!orders ? (
          <Skeleton style={s.skCard} />
        ) : (
          history.map((o) => (
            <OrderCard
              key={o.orderId}
              compact
              done
              style={s.historyCard}
              eyebrow={o.productName}
              title={`#${o.orderId}`}
              statusLabel="Received"
              statusIcon="check"
              sideLabel="Delivered"
              sideValue={o.deliveredAt ? formatDay(o.deliveredAt, now) : '—'}
              onPress={() => onOpenOrder(o.orderId)}
            />
          ))
        )}
      </View>
    </ScrollView>
  );
}

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    flex: { flex: 1 },
    pad: { paddingHorizontal: 18 },
    row: { flexDirection: 'row', gap: 12 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    hello: { fontSize: 18, fontWeight: '800', color: t.text },
    addrRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    addr: { flex: 1, fontSize: 12, color: t.muted },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 18,
      paddingHorizontal: 14,
      height: 50,
      borderRadius: 16,
      backgroundColor: t.surface,
    },
    searchInput: { flex: 1, fontSize: 14, color: t.text, paddingVertical: 0 },
    searchGo: { fontSize: 14, fontWeight: '700', color: t.accent },
    notFound: { marginTop: 8, fontSize: 12, color: t.bad },
    carousel: { paddingHorizontal: 18, gap: 12 },
    empty: { padding: 20, borderRadius: 20, backgroundColor: t.surface, alignItems: 'center' },
    emptyText: { color: t.muted, fontSize: 13 },
    actions: { flexDirection: 'row', justifyContent: 'space-between' },
    action: { alignItems: 'center', width: '23%' },
    actionIcon: {
      width: 58,
      height: 58,
      borderRadius: 18,
      backgroundColor: t.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionLabel: { marginTop: 6, fontSize: 12, fontWeight: '600', color: t.text },
    pressed: { opacity: 0.7 },
    historyCard: { marginBottom: 12 },
    skCard: { height: 128, borderRadius: 22 },
  });
