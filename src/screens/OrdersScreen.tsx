import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '../components/icons';
import { Skeleton, StatusPill, useStyles } from '../components/ui';
import { useNow } from '../hooks/useNow';
import { useSafeInsets } from '../hooks/useSafeInsets';
import { Palette } from '../theme';
import { OrderSummary } from '../types';
import { TAB_BAR_SPACE } from './HomeScreen';
import { etaShort, formatDay, formatRupees, STATUS_LABEL } from './trackingCopy';

type Filter = 'all' | 'active' | 'delivered';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'delivered', label: 'Delivered' },
];

export function OrdersScreen({ orders, onOpenOrder }: { orders?: OrderSummary[]; onOpenOrder: (id: string) => void }) {
  const [s, t] = useStyles(makeStyles);
  const insets = useSafeInsets();
  const now = useNow(5000);
  const [filter, setFilter] = useState<Filter>('all');

  const shown = useMemo(
    () =>
      (orders ?? []).filter((o) =>
        filter === 'all' ? true : filter === 'active' ? o.status !== 'DELIVERED' : o.status === 'DELIVERED',
      ),
    [orders, filter],
  );

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: TAB_BAR_SPACE + insets.bottom, paddingHorizontal: 18 }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={s.title}>Your orders</Text>
      <View style={s.chips}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              style={[s.chip, on && s.chipOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[s.chipText, on && s.chipTextOn]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {!orders
        ? [0, 1, 2].map((i) => <Skeleton key={i} style={s.skRow} />)
        : shown.map((o) => {
            const done = o.status === 'DELIVERED';
            return (
              <Pressable
                key={o.orderId}
                onPress={() => onOpenOrder(o.orderId)}
                style={({ pressed }) => [s.row, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Order ${o.orderId}, ${STATUS_LABEL[o.status]}`}
              >
                <Image source={{ uri: o.imageUrl }} style={s.img} />
                <View style={s.flex}>
                  <View style={s.rowTop}>
                    <Text style={s.id}>#{o.orderId}</Text>
                    <StatusPill
                      label={done ? 'Delivered' : o.status === 'OUT_FOR_DELIVERY' ? `On the way · ${etaShort(o.estimatedArrival, now)}` : STATUS_LABEL[o.status]}
                      tone={done ? 'done' : o.status === 'OUT_FOR_DELIVERY' ? 'live' : 'wait'}
                    />
                  </View>
                  <Text style={s.product} numberOfLines={1}>
                    {o.productName}
                  </Text>
                  <Text style={s.meta}>
                    {formatRupees(o.amount)} · {o.isCod ? 'Cash' : 'Paid online'} ·{' '}
                    {done && o.deliveredAt ? formatDay(o.deliveredAt, now) : formatDay(o.placedAt, now)}
                  </Text>
                </View>
                <Icon name="chevron" size={20} color={t.faint} />
              </Pressable>
            );
          })}
      {orders && !shown.length && <Text style={s.empty}>Nothing here yet.</Text>}
    </ScrollView>
  );
}

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    flex: { flex: 1 },
    title: { fontSize: 26, fontWeight: '800', color: t.text, letterSpacing: -0.5 },
    chips: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 8 },
    chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, backgroundColor: t.surface },
    chipOn: { backgroundColor: t.ink },
    chipText: { fontSize: 13, fontWeight: '600', color: t.muted },
    chipTextOn: { color: t.onInk },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 10,
      padding: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: t.line,
      backgroundColor: t.card,
    },
    pressed: { opacity: 0.8 },
    img: { width: 58, height: 58, borderRadius: 14, backgroundColor: t.surface },
    rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    id: { fontSize: 15, fontWeight: '800', color: t.text },
    product: { fontSize: 13, color: t.text, marginTop: 3 },
    meta: { fontSize: 11.5, color: t.muted, marginTop: 3 },
    empty: { marginTop: 30, textAlign: 'center', color: t.muted },
    skRow: { height: 84, borderRadius: 18, marginTop: 10 },
  });
