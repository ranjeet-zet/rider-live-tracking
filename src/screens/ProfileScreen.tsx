import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { Icon, IconName } from '../components/icons';
import { Avatar, Card, SectionTitle, useStyles } from '../components/ui';
import { useSafeInsets } from '../hooks/useSafeInsets';
import { CUSTOMER_PROFILE } from '../mock/mockBackend';
import { Palette } from '../theme';
import { TAB_BAR_SPACE } from './HomeScreen';

export function ProfileScreen({ onReplay }: { onReplay?: () => void }) {
  const [s, t] = useStyles(makeStyles);
  const insets = useSafeInsets();
  const scheme = useColorScheme();

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: TAB_BAR_SPACE + insets.bottom, paddingHorizontal: 18 }}
    >
      <Text style={s.title}>Profile</Text>
      <View style={s.head}>
        <Avatar name={CUSTOMER_PROFILE.name} size={64} />
        <View>
          <Text style={s.name}>{CUSTOMER_PROFILE.name}</Text>
          <Text style={s.muted}>{CUSTOMER_PROFILE.phoneMasked}</Text>
        </View>
      </View>

      <SectionTitle title="Saved address" />
      <Card style={s.addr}>
        <View style={s.addrIcon}>
          <Icon name="home" size={20} color={t.accent} />
        </View>
        <View style={s.flex}>
          <Text style={s.rowTitle}>{CUSTOMER_PROFILE.address.label}</Text>
          <Text style={s.muted}>{CUSTOMER_PROFILE.address.line}</Text>
        </View>
      </Card>

      <SectionTitle title="Settings" />
      <Card style={s.list}>
        <Row icon="moon" title="Appearance" value={`Follows system · ${scheme === 'dark' ? 'Dark' : 'Light'}`} styles={s} t={t} />
        <Row icon="bell" title="Order updates" value="Push + live tracking" styles={s} t={t} />
        <Row icon="lock" title="Calls" value="Masked number" styles={s} t={t} last={!onReplay} />
        {onReplay && (
          <Row icon="replay" title="Restart demo trips" value="Replays every mock order" onPress={onReplay} styles={s} t={t} last />
        )}
      </Card>
      <View style={s.brand}>
        <Image source={require('../../assets/logo-mark.png')} style={s.brandLogo} accessibilityIgnoresInvertColors />
        <Text style={s.brandName}>Arrivo</Text>
        <Text style={s.version}>Your order, arriving live · v0.0.1</Text>
      </View>
    </ScrollView>
  );
}

function Row({
  icon,
  title,
  value,
  onPress,
  last,
  styles: s,
  t,
}: {
  icon: IconName;
  title: string;
  value: string;
  onPress?: () => void;
  last?: boolean;
  styles: ReturnType<typeof makeStyles>;
  t: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [s.row, !last && s.rowLine, pressed && s.pressed]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <Icon name={icon} size={20} color={t.text} />
      <View style={s.flex}>
        <Text style={s.rowTitle}>{title}</Text>
        <Text style={s.muted}>{value}</Text>
      </View>
      {onPress && <Icon name="chevron" size={20} color={t.faint} />}
    </Pressable>
  );
}

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    flex: { flex: 1 },
    title: { fontSize: 26, fontWeight: '800', color: t.text, letterSpacing: -0.5 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 },
    name: { fontSize: 20, fontWeight: '800', color: t.text },
    muted: { fontSize: 12.5, color: t.muted, marginTop: 2 },
    addr: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    addrIcon: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: t.accentTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    list: { paddingVertical: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
    rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line },
    rowTitle: { fontSize: 14, fontWeight: '700', color: t.text },
    pressed: { opacity: 0.7 },
    brand: { marginTop: 28, alignItems: 'center' },
    brandLogo: { width: 44, height: 44 },
    brandName: { marginTop: 8, fontSize: 15, fontWeight: '800', color: t.ink },
    version: { marginTop: 2, textAlign: 'center', fontSize: 11, color: t.faint },
  });
