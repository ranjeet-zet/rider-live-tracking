/**
 * useDataWarehouse(orderId)
 *
 * One hook that gathers tracking data from every source (REST snapshot, WebSocket,
 * HTTP polling fallback, FCM push) into a single state object for the screen.
 * Components never know which transport a value came from.
 */
import { useEffect, useMemo, useReducer } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

import { mockDeps } from '../mock/mockBackend';
import { TrackingDeps } from '../types';
import { DEFAULT_CONFIG, TrackingConfig, TrackingConnection } from './TrackingConnection';
import { initialTrackingState, trackingReducer, TrackingState } from './trackingReducer';

export interface UseDataWarehouseOptions {
  deps?: TrackingDeps; // inject real API/socket/FCM here; defaults to the mock backend
  config?: Partial<TrackingConfig>;
}

export function useDataWarehouse(orderId: string, options: UseDataWarehouseOptions = {}): TrackingState {
  const [state, dispatch] = useReducer(trackingReducer, initialTrackingState);
  const deps = options.deps ?? mockDeps;
  // Callers often pass an inline object; key on its contents so we don't reconnect every render.
  const configKey = JSON.stringify(options.config ?? {});
  const config = useMemo<TrackingConfig>(() => ({ ...DEFAULT_CONFIG, ...options.config }), [configKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const conn = new TrackingConnection(orderId, deps, dispatch, config);
    conn.start();

    // Background → pause socket/polling (battery + data). Foreground → refetch + reconnect.
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {conn.resume();}
      else if (s === 'background') {conn.pause();}
    });

    // Customer's own connectivity. isInternetReachable can be null while unknown: treat as online.
    const unsubNet = NetInfo.addEventListener((net) => {
      conn.setOnline(Boolean(net.isConnected) && net.isInternetReachable !== false);
    });

    return () => {
      appSub.remove();
      unsubNet();
      conn.stop();
    };
  }, [orderId, deps, config]);

  return state;
}
