/** Small shared building blocks for every screen. */
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';

import { Palette, useTheme } from '../theme';
import { GradientFill, Icon, IconName, ParcelBox } from './icons';

export function useStyles<T>(factory: (t: Palette) => T): [T, Palette] {
  const t = useTheme();
  return [useMemo(() => factory(t), [factory, t]), t];
}

// ---------------------------------------------------------------------------------------------

/** Pastel order card from the design: big title, Status / Arrival columns, parcel illustration. */
export function OrderCard({
  eyebrow,
  title,
  statusLabel,
  statusIcon,
  sideLabel,
  sideValue,
  done,
  onPress,
  style,
  compact,
}: {
  eyebrow?: string;
  title: ReactNode;
  statusLabel: string;
  statusIcon: IconName;
  sideLabel: string;
  sideValue: string;
  done?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const [s, t] = useStyles(cardStyles);
  const body = (
    <View style={[s.card, compact && s.cardCompact, style]}>
      <GradientFill colors={done ? t.gradDone : t.gradActive} radius={22} />
      <View style={s.flex}>
        {eyebrow && (
          <Text style={s.eyebrow} numberOfLines={1}>
            {eyebrow}
          </Text>
        )}
        {typeof title === 'string' ? (
          <Text style={[s.title, compact && s.titleCompact]} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          title
        )}
        <View style={s.cols}>
          <View style={s.col}>
            <Text style={s.label}>Status</Text>
            <View style={s.valueRow}>
              <Icon name={statusIcon} size={15} color={t.text} />
              <Text style={s.value} numberOfLines={1}>
                {statusLabel}
              </Text>
            </View>
          </View>
          <View style={s.col}>
            <Text style={s.label}>{sideLabel}</Text>
            <Text style={s.value} numberOfLines={1}>
              {sideValue}
            </Text>
          </View>
        </View>
      </View>
      <View style={s.art}>
        <ParcelBox size={compact ? 64 : 78} done={done} />
      </View>
    </View>
  );
  if (!onPress) {return body;}
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && s.pressed}>
      {body}
    </Pressable>
  );
}

const cardStyles = (t: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    card: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 22, overflow: 'hidden', minHeight: 128 },
    cardCompact: { minHeight: 112, padding: 14 },
    eyebrow: { fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 2 },
    title: { fontSize: 24, fontWeight: '800', color: t.text, letterSpacing: -0.4 },
    titleCompact: { fontSize: 21 },
    cols: { flexDirection: 'row', marginTop: 12, gap: 16 },
    col: { flexShrink: 1 },
    label: { fontSize: 11, color: t.muted, marginBottom: 3 },
    valueRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    value: { fontSize: 13, fontWeight: '700', color: t.text },
    art: { marginLeft: 6 },
    pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  });

// ---------------------------------------------------------------------------------------------

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [s] = useStyles(baseStyles);
  return <View style={[s.card, style]}>{children}</View>;
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const [s] = useStyles(baseStyles);
  return (
    <View style={s.sectionRow}>
      <Text style={s.sectionTitle}>{title}</Text>
      {action && (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text style={s.sectionAction}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** "Label ........ Value" row, as in the design's detail list. */
export function KeyValue({ label, value, right, last }: { label: string; value?: string; right?: ReactNode; last?: boolean }) {
  const [s] = useStyles(baseStyles);
  return (
    <View style={[s.kv, last && s.kvLast]}>
      <Text style={s.kvLabel}>{label}</Text>
      {right ?? (
        <Text style={s.kvValue} numberOfLines={2}>
          {value}
        </Text>
      )}
    </View>
  );
}

/** Black pill primary button. */
export function InkButton({
  label,
  icon,
  onPress,
  style,
  a11y,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  a11y?: string;
}) {
  const [s, t] = useStyles(baseStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      style={({ pressed }) => [s.ink, pressed && s.pressed, style]}
    >
      {icon && <Icon name={icon} size={18} color={t.onInk} />}
      <Text style={s.inkText}>{label}</Text>
    </Pressable>
  );
}

/** Round outlined icon button. */
export function RoundButton({
  icon,
  onPress,
  a11y,
  filled,
  badge,
  style,
}: {
  icon: IconName;
  onPress: () => void;
  a11y: string;
  filled?: boolean;
  badge?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [s, t] = useStyles(baseStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={({ pressed }) => [s.round, filled && s.roundFilled, pressed && s.pressed, style]}
    >
      <Icon name={icon} size={20} color={t.text} />
      {!!badge && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Avatar({ name, size = 46 }: { name: string; size?: number }) {
  const [s] = useStyles(baseStyles);
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[s.avatarText, { fontSize: size * 0.4 }]}>{name[0]}</Text>
    </View>
  );
}

/** Indian number plate: EVs get the green plate. */
export function Plate({ number, ev }: { number: string; ev: boolean }) {
  const [s] = useStyles(baseStyles);
  return (
    <View style={[s.plate, ev && s.plateEv]}>
      <Text style={[s.plateText, ev && s.plateTextEv]}>{number}</Text>
    </View>
  );
}

export function StatusPill({ label, tone }: { label: string; tone: 'live' | 'done' | 'wait' }) {
  const [s, t] = useStyles(baseStyles);
  const bg = tone === 'live' ? t.accentTint : tone === 'done' ? t.successTint : t.amberTint;
  const fg = tone === 'live' ? t.accent : tone === 'done' ? t.success : t.amber;
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <View style={[s.pillDot, { backgroundColor: fg }]} />
      <Text style={[s.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

const baseStyles = (t: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: t.card, borderRadius: 20, borderWidth: 1, borderColor: t.line, padding: 16 },
    sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 12 },
    sectionTitle: { fontSize: 17, fontWeight: '800', color: t.text, letterSpacing: -0.2 },
    sectionAction: { fontSize: 13, fontWeight: '600', color: t.muted },
    kv: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 16,
      paddingVertical: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.line,
    },
    kvLast: { borderBottomWidth: 0 },
    kvLabel: { fontSize: 13, color: t.muted },
    kvValue: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: t.text, textAlign: 'right' },
    ink: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 52,
      borderRadius: 26,
      paddingHorizontal: 22,
      backgroundColor: t.ink,
    },
    inkText: { color: t.onInk, fontSize: 15, fontWeight: '700' },
    round: {
      width: 52,
      height: 52,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: t.line,
      backgroundColor: t.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roundFilled: {
      borderWidth: 0,
      shadowColor: t.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 6,
    },
    badge: {
      position: 'absolute',
      top: 8,
      right: 8,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      paddingHorizontal: 3,
      backgroundColor: t.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
    pressed: { opacity: 0.8 },
    avatar: { backgroundColor: t.accentTint, alignItems: 'center', justifyContent: 'center' },
    avatarText: { fontWeight: '800', color: t.accent },
    plate: {
      borderWidth: 1,
      borderColor: t.text,
      backgroundColor: '#fff',
      borderRadius: 4,
      paddingHorizontal: 5,
      paddingVertical: 1,
    },
    plateEv: { backgroundColor: '#1E7B34', borderColor: '#14532A' },
    plateText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: '#16181D' },
    plateTextEv: { color: '#fff' },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
    pillDot: { width: 6, height: 6, borderRadius: 3 },
    pillText: { fontSize: 11, fontWeight: '700' },
  });

// ---------------------------------------------------------------------------------------------

/** Text that slides/fades when its value changes (ETA "3 min" → "2 min"). */
export function AnimatedSwap({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const [shown, setShown] = useState(text);
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (text === shown) {return;}
    Animated.timing(v, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setShown(text);
      Animated.spring(v, { toValue: 1, damping: 14, stiffness: 180, useNativeDriver: true }).start();
    });
  }, [text, shown, v]);
  return (
    <Animated.Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}
    >
      {shown}
    </Animated.Text>
  );
}

/** Pulsing placeholder block for loading states. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View
      style={[
        { backgroundColor: t.dark ? '#262A31' : '#E6E8EC', borderRadius: 10 },
        style,
        { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
      ]}
    />
  );
}

/** One-shot confetti burst for the delivered moment. */
export function Confetti({ onDone }: { onDone?: () => void }) {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const pieces = useMemo(() => {
    const palette = [t.accent, '#FFB547', t.success, '#5B8DEF', '#B57BFF'];
    return Array.from({ length: 40 }, (_, i) => ({
      x: width * 0.5 + (Math.random() - 0.5) * width * 0.3,
      spreadX: (Math.random() - 0.5) * width * 1.1,
      rise: 120 + Math.random() * 220,
      fall: height * (0.55 + Math.random() * 0.35),
      delay: Math.random() * 180,
      duration: 1700 + Math.random() * 900,
      spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
      color: palette[i % palette.length],
      w: 6 + Math.random() * 6,
      h: 9 + Math.random() * 8,
    }));
  }, [width, height, t.accent, t.success]);
  const values = useRef(pieces.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.parallel(
      values.map((v, i) =>
        Animated.timing(v, {
          toValue: 1,
          duration: pieces[i].duration,
          delay: pieces[i].delay,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ),
    ).start(() => onDone?.());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => {
        const v = values[i];
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: p.x,
              top: height * 0.42,
              width: p.w,
              height: p.h,
              borderRadius: 2,
              backgroundColor: p.color,
              opacity: v.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, p.spreadX] }) },
                {
                  // Up fast, then gravity: a parabola sampled at a few points (native driver can't ease per-interpolation).
                  translateY: v.interpolate({
                    inputRange: [0, 0.1, 0.2, 0.3, 0.5, 0.75, 1],
                    outputRange: [0, -p.rise * 0.7, -p.rise * 0.96, -p.rise, -p.rise + p.fall * 0.22, -p.rise + p.fall * 0.6, p.fall - p.rise],
                  }),
                },
                { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}
