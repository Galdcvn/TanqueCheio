import { useCallback, useEffect, useRef, useState } from 'react';

import TanqueTracking from '../../modules/tanque-tracking';
import type { TrackingStatus } from '../../modules/tanque-tracking';

/**
 * Espera o estado nativo satisfazer `done`.
 *
 * A ponte JS->service é assíncrona de verdade: o AsyncFunction retorna assim
 * que o Intent é enfileirado, não quando o service agiu. Sem esta espera a UI
 * mostrava estado obsoleto logo após Iniciar/Parar. A expiração garante que
 * nunca travamos a tela se algo no service falhar silenciosamente.
 */
async function waitFor(
  done: (status: TrackingStatus) => boolean,
  timeoutMs: number
): Promise<TrackingStatus> {
  const deadline = Date.now() + timeoutMs;
  let last = await TanqueTracking.getStatus();
  while (!done(last) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    last = await TanqueTracking.getStatus();
  }
  return last;
}

const INITIAL: TrackingStatus = {
  isRunning: false,
  tripId: null,
  startedAt: null,
  distanceMeters: 0,
  acceptedPoints: 0,
  rejectedPoints: 0,
  estimatedMeters: 0,
  gapEvents: 0,
  currentSpeedMps: null,
  source: 'none',
  lastError: null,
};

export function useTracking() {
  const [status, setStatus] = useState<TrackingStatus>(INITIAL);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    // Sincroniza o estado nativo no primeiro render e a cada mudanca.
    TanqueTracking.getStatus().then((s) => {
      if (mounted.current) setStatus(s);
    });
    const sub = TanqueTracking.addListener('onStatusChange', (next) => {
      if (mounted.current) setStatus(next);
    });
    return () => {
      sub.remove();
    };
  }, []);

  const start = useCallback(async () => {
    setBusy(true);
    try {
      await TanqueTracking.start();
      // `start()` devolve o estado no instante em que o Intent foi enviado: o
      // service ainda pode não ter rodado onStartCommand. Sem esta espera o
      // botão continuava mostrando "PARADO" (ou o erro) e o usuário achava que
      // não tinha começado.
      const started = await waitFor(
        (s) => s.isRunning || s.lastError != null,
        3000
      );
      if (mounted.current) setStatus(started);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, []);

  const stop = useCallback(async () => {
    setBusy(true);
    try {
      await TanqueTracking.stop();
      // Mesma razao do start: o service grava o trecho ao receber o Intent de
      // parada, entao o `stop()` devolve o estado ainda "rodando".
      const stopped = await waitFor((s) => !s.isRunning, 3000);
      if (mounted.current) setStatus(stopped);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    const next = await TanqueTracking.getStatus();
    if (mounted.current) setStatus(next);
  }, []);

  return { status, busy, start, stop, refresh };
}