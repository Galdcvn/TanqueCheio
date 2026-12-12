import { useEffect } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import { useTracking } from './useTracking';

const TAG = 'tracking-active';

/**
 * Mantém a tela ligada enquanto o rastreamento está ativo, independente da aba.
 * Reduz buracos de GPS causados pelo apagamento da tela.
 */
export function TrackingKeepAwake() {
  const { status } = useTracking();

  useEffect(() => {
    if (status.isRunning) {
      void activateKeepAwakeAsync(TAG).catch(() => {});
    } else {
      void deactivateKeepAwake(TAG).catch(() => {});
    }
    return () => {
      void deactivateKeepAwake(TAG).catch(() => {});
    };
  }, [status.isRunning]);

  return null;
}
