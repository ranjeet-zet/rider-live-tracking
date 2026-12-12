import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { STEP_LABELS } from '../screens/trackingCopy';
import { clamp } from '../utils/geo';
import { Palette, useTheme } from '../theme';
import { Icon } from './icons';

interface Props {
  /** Index of the step in progress; earlier steps are done. */
  active: number;
  /** 0..1 progress of the bar leaving the active step (e.g. share of the trip covered). */
  partial?: number;
  complete?: boolean;
}

/** Horizontal order tracker. The bar after the active step fills as the rider gets closer. */
export function ProgressSteps({ active, partial = 0, complete = false }: Props) {
  const t = useTheme();
  const styles = useMemo(() => makeStyles(t), [t]);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (complete) {return;}
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [complete, pulse]);

  const segFill = (seg: number) => (complete || seg < active ? 1 : seg === active ? clamp(partial, 0, 1) : 0);

  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Order progress: ${complete ? 'Delivered' : STEP_LABELS[active]}`}
    >
      {STEP_LABELS.map((label, i) => {
        const done = complete || i < active;
        const current = !complete && i === active;
        const leftFill = i === 0 ? null : clamp(segFill(i - 1) * 2 - 1, 0, 1);
        const rightFill = i === STEP_LABELS.length - 1 ? null : clamp(segFill(i) * 2, 0, 1);
        return (
          <View key={label} style={styles.col}>
            <View style={styles.track}>
              <Half fill={leftFill} styles={styles} />
              <View style={styles.dotBox}>
                {current && (
                  <Animated.View
                    style={[
                      styles.halo,
                      {
                        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
                        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
                      },
                    ]}
                  />
                )}
                <View style={[styles.dot, done && styles.dotDone, current && styles.dotCurrent]}>
                  {done && <Icon name="check" size={11} color={t.onInk} />}
                </View>
              </View>
              <Half fill={rightFill} styles={styles} />
            </View>
            <Text numberOfLines={1} style={[styles.label, (done || current) && styles.labelOn, current && styles.labelCurrent]}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Half({ fill, styles }: { fill: number | null; styles: ReturnType<typeof makeStyles> }) {
  if (fill === null) {return <View style={styles.half} />;}
  return (
    <View style={[styles.half, styles.halfTrack]}>
      <View style={[styles.halfFill, { width: `${fill * 100}%` }]} />
    </View>
  );
}

const DOT = 18;

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row' },
    col: { flex: 1, alignItems: 'center' },
    track: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
    half: { flex: 1, height: 3 },
    halfTrack: { backgroundColor: t.line, overflow: 'hidden' },
    halfFill: { height: 3, backgroundColor: t.ink },
    dotBox: { width: DOT, height: DOT, alignItems: 'center', justifyContent: 'center' },
    halo: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: t.accent },
    dot: {
      width: DOT,
      height: DOT,
      borderRadius: DOT / 2,
      backgroundColor: t.card,
      borderWidth: 2,
      borderColor: t.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dotDone: { backgroundColor: t.ink, borderColor: t.ink },
    dotCurrent: { borderColor: t.accent, borderWidth: 5 },
    label: { marginTop: 6, fontSize: 11, color: t.faint },
    labelOn: { color: t.text },
    labelCurrent: { fontWeight: '700', color: t.accent },
  });
