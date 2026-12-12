import React, { useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeInsetsProvider } from './src/hooks/useSafeInsets';
import { __resetMockBackend } from './src/mock/mockBackend';
import { AppNavigator } from './src/navigation/AppNavigator';
import { useTheme } from './src/theme';

export default function App() {
  const t = useTheme();
  // Bumping the key remounts the app against fresh mock trips (dev builds only).
  const [run, setRun] = useState(0);
  const replay = () => {
    __resetMockBackend();
    setRun((r) => r + 1);
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      {/* Edge-to-edge: content draws under a transparent status bar. */}
      <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
      <SafeInsetsProvider>
        <AppNavigator key={run} onReplay={__DEV__ ? replay : undefined} />
      </SafeInsetsProvider>
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
