import React, { createContext, ReactNode, useContext, useRef, useState } from 'react';
import { Platform, SafeAreaView, StatusBar, StyleSheet, View } from 'react-native';

export interface Insets {
  top: number;
  bottom: number;
}

const InsetsContext = createContext<Insets>({ top: 0, bottom: 0 });

/** Safe-area insets for the edge-to-edge layout. */
export const useSafeInsets = () => useContext(InsetsContext);

/**
 * Provides top/bottom insets so content can draw under the status bar (map edge-to-edge)
 * while text and buttons stay clear of it. iOS: measured with an invisible SafeAreaView.
 * Android: the translucent status bar height. Avoids adding a native safe-area dependency.
 */
export function SafeInsetsProvider({ children }: { children: ReactNode }) {
  const [insets, setInsets] = useState<Insets>({
    top: Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 0,
    bottom: 0,
  });
  const outerH = useRef(0);

  const probe =
    Platform.OS === 'ios' ? (
      <SafeAreaView
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        onLayout={(e) => {
          outerH.current = e.nativeEvent.layout.height;
        }}
      >
        <View
          style={styles.fill}
          onLayout={(e) => {
            const { y, height } = e.nativeEvent.layout;
            const next = { top: Math.round(y), bottom: Math.max(0, Math.round(outerH.current - y - height)) };
            setInsets((prev) => (prev.top === next.top && prev.bottom === next.bottom ? prev : next));
          }}
        />
      </SafeAreaView>
    ) : null;

  return (
    <InsetsContext.Provider value={insets}>
      <View style={styles.fill}>
        {probe}
        {children}
      </View>
    </InsetsContext.Provider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
