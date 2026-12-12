import { useCallback, useEffect, useState } from 'react';

import { listOrders } from '../mock/mockBackend';
import { OrderSummary } from '../types';

/**
 * The customer's orders for Home / Orders. Polled while the screen is mounted: the list only needs
 * coarse freshness (status + ETA); the live map has its own socket.
 */
export function useOrders(intervalMs = 3000) {
  const [orders, setOrders] = useState<OrderSummary[]>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const next = await listOrders();
        if (alive) {
          setOrders(next);
          setError(undefined);
        }
      } catch (e) {
        if (alive) {setError(e instanceof Error ? e.message : String(e));}
      }
    };
    load();
    const id = setInterval(load, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [intervalMs, tick]);

  const refresh = useCallback(() => setTick((x) => x + 1), []);
  return { orders, error, refresh };
}
