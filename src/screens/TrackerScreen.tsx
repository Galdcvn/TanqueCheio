import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';

import {
  getPermissionSteps,
  isAndroid,
  openAppNotificationSettings,
  openAppSettings,
  openBatteryOptimizationSettings,
  openLocationSettings,
  requestBackground,
  requestForeground,
  requestNotifications,
} from '../permissions';
import type { PermissionStep } from '../permissions';
import { fmtKm, fmtSpeedKmh } from '../fuel/format';
import { useTracking } from '../tracking/useTracking';
import { useFuel } from '../fuel/FuelContext';
import { color, radius, spacing } from '../theme';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Sheet } from '../components/ui/Sheet';
import { TextField } from '../components/ui/TextField';
import {
  buildRouteUrl,
  isNavigationApp,
  NAVIGATION_APPS,
  navigationAppLabel,
  supportsWaypoints,
  waypointSupportNote,
  type NavigationApp,
  type RouteDestination,
} from '../navigation/routeLinks';
import {
  parseRouteHistory,
  recordRoute,
  removeRoute,
  routeLabel,
  serializeRouteHistory,
  toggleFavorite,
  type SavedRoute,
} from '../navigation/routeHistory';

/** Abaixo disso nao ha trecho a perder, entao o dialogo de parada e ruido. */
const CONFIRM_STOP_METERS = 100;
const LAST_NAV_APP_KEY = 'drive.lastNavApp';
const ROUTE_HISTORY_KEY = 'drive.routeHistory';

function stepAction(step: PermissionStep): (() => Promise<void> | void) | null {
  if (step.granted) return null;
  switch (step.key) {
    case 'foreground':
      return async () => {
        await requestForeground();
      };
    case 'background':
      return async () => {
        await requestBackground();
      };
    case 'services':
      return openLocationSettings;
    case 'notifications':
      return async () => {
        await requestNotifications();
      };
    default:
      return null;
  }
}

export default function TrackerScreen() {
  const { status, busy, start, stop, refresh } = useTracking();
  const { activeVehicle, vehicles, setActiveVehicle } = useFuel();
  const [steps, setSteps] = useState<PermissionStep[]>([]);
  const [loadingPerms, setLoadingPerms] = useState(true);
  const [destination, setDestination] = useState('');
  const [waypoints, setWaypoints] = useState<string[]>([]);
  const [routeHistory, setRouteHistory] = useState<SavedRoute[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [navApp, setNavApp] = useState<NavigationApp>('google_maps');
  const [overlayGranted, setOverlayGranted] = useState(() => {
    try {
      return TanqueTracking.hasOverlayPermission();
    } catch {
      return false;
    }
  });
  const [driveBusy, setDriveBusy] = useState(false);
  const [vehicleSheet, setVehicleSheet] = useState(false);

  /**
   * Relógio próprio de 1s. O evento `onStatusChange` só chega a cada ponto GPS
   * (a cada 2s, ou vários segundos se o sinal estiver ruim), então mostrar o
   * tempo a partir de Date.now() sem um timer próprio congelava os segundos.
   */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const elapsed =
    status.startedAt != null ? Math.max(0, Math.floor((now - status.startedAt) / 1000)) : 0;
  const timer = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(
    elapsed % 60
  ).padStart(2, '0')}`;

  const reloadPerms = useCallback(async () => {
    const next = await getPermissionSteps();
    if (!isAndroid) {
      // A UI de permissões em degraus só existe no Android.
      setSteps([]);
    }
    setSteps(next);
    setLoadingPerms(false);
  }, []);

  const refreshOverlay = useCallback(() => {
    try {
      setOverlayGranted(TanqueTracking.hasOverlayPermission());
    } catch {
      setOverlayGranted(false);
    }
  }, []);

  useEffect(() => {
    void reloadPerms();
    refreshOverlay();
    // Enquanto parado nao faz sentido consultar permissao a cada 2s: o app fica
    // acordado, e o usuario nao mudou nada. So enquanto ha gravacao em curso a
    // tela precisa se atualizar sozinha (a reserva vaza permissao de localizacao
    // no meio da viagem, por exemplo).
    if (!status.isRunning) return;
    const unsub = setInterval(() => {
      void reloadPerms();
      refreshOverlay();
    }, 2000);
    return () => clearInterval(unsub);
  }, [reloadPerms, refreshOverlay, status.isRunning]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = await TanqueTracking.getSetting(LAST_NAV_APP_KEY);
        if (!cancelled && isNavigationApp(saved)) setNavApp(saved);
      } catch {
        // sem persistência disponível: usa padrão
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await TanqueTracking.getSetting(ROUTE_HISTORY_KEY);
        if (!cancelled) setRouteHistory(parseRouteHistory(raw));
      } catch {
        // sem histórico
      } finally {
        if (!cancelled) setHistoryLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!historyLoaded) return;
    void TanqueTracking.setSetting(ROUTE_HISTORY_KEY, serializeRouteHistory(routeHistory)).catch(() => {});
  }, [historyLoaded, routeHistory]);

  const km = status.distanceMeters / 1000;
  const missing = steps.filter((s) => !s.granted);

  /**
   * Parar e um toque so, mas e o unico que **descarta** trabalho: o trecho
   * gravado e salvo. Acidentalmente aberto pelo acesso a tela ou pela manga da
   * camisa, a pessoa perderia a viagem sem nenhum sinal de que tocou ali. Por
   * isso so perguntamos quando ha trecho de verdade para perder — abaixo de
   * `CONFIRM_STOP_METERS` o dialogo seria ruido a cada toque.
   */
  const toggleRecording = useCallback(() => {
    if (!status.isRunning) {
      // Um pulso curto no start e o retorno tátil de que o GPS pegou: olhando
      // para o veículo parado no estacionamento, dava para nao ver a troca de
      // estado na tela.
      Vibration.vibrate(35);
      void start();
      return;
    }

    const finish = () => {
      Vibration.vibrate([0, 40, 90, 40]);
      void stop();
    };

    if (status.distanceMeters < CONFIRM_STOP_METERS) {
      finish();
      return;
    }

    Alert.alert(
      'Parar o rastreamento?',
      `O trecho atual tem ${status.distanceMeters.toFixed(0)} m e será salvo.`,
      [
        { text: 'Continuar gravando', style: 'cancel' },
        { text: 'Parar e salvar', style: 'destructive', onPress: finish },
      ]
    );
  }, [status.isRunning, status.distanceMeters, start, stop]);

  useEffect(() => {
    if (!status.lastError) return;
    Vibration.vibrate([0, 60, 120, 60, 120, 60]);
  }, [status.lastError]);

  const ensureTrackingReady = useCallback(async (): Promise<boolean> => {
    const currentSteps = await getPermissionSteps();
    setSteps(currentSteps);
    const missingNow = currentSteps.filter((s) => !s.granted);
    if (missingNow.length === 0) return true;

    const first = missingNow[0];
    const action = stepAction(first);
    Alert.alert(
      'Ajuste necessário antes de dirigir',
      `${first.label}: ${first.explanation}`,
      [
        { text: 'Agora não', style: 'cancel' },
        ...(action
          ? [
              {
                text: first.actionLabel ?? 'Ajustar',
                onPress: () => {
                  void (async () => {
                    await action();
                    // dá tempo do sistema aplicar (especialmente notificações)
                    setTimeout(() => void reloadPerms(), 800);
                  })();
                },
              },
            ]
          : []),
        ...(first.key === 'background'
          ? [
              {
                text: 'Abrir configurações do app',
                onPress: () => {
                  void openAppSettings();
                },
              },
            ]
          : []),
        ...(first.key === 'notifications'
          ? [
              {
                text: 'Config. de notificações',
                onPress: () => {
                  void openAppNotificationSettings();
                },
              },
            ]
          : []),
      ]
    );
    return false;
  }, [reloadPerms]);

  const ensureOverlay = useCallback(async (): Promise<boolean> => {
    let granted = false;
    try {
      granted = TanqueTracking.hasOverlayPermission();
      setOverlayGranted(granted);
    } catch {
      granted = false;
    }
    if (!granted) {
      // Aviso não-bloqueante: o checklist na tela já indica overlay ausente.
      // Não bloqueia a navegação.
      return false;
    }
    try {
      await TanqueTracking.startOverlay();
      return true;
    } catch (e) {
      // Falha ao iniciar não deve impedir a navegação.
      console.warn('[drive] overlay start failed', e);
      return false;
    }
  }, []);

  const cleanWaypoints = useCallback(() => waypoints.map((w) => w.trim()).filter((w) => w.length > 0), [waypoints]);

  const rememberRoute = useCallback(
    (place: RouteDestination) => {
      setRouteHistory((prev) => recordRoute(prev, place, Date.now()));
    },
    []
  );

  const openNavigation = useCallback(
    async (place: RouteDestination, app: NavigationApp): Promise<boolean> => {
      const normalized: RouteDestination = {
        destination: place.destination.trim(),
        waypoints: (place.waypoints ?? []).map((w) => w.trim()).filter((w) => w.length > 0),
      };
      const url = buildRouteUrl(app, normalized);
      try {
        // canOpenURL pode retornar false por visibilidade de pacote no Android;
        // tentamos abrir mesmo assim e tratamos o erro real.
        const supported = await Linking.canOpenURL(url).catch(() => false);
        if (!supported) {
          try {
            await Linking.openURL(url);
          } catch {
            Alert.alert(
              'App de navegação não encontrado',
              `${navigationAppLabel(app)} não pôde ser aberto. Tente "Outro app" ou instale o app de navegação.`
            );
            return false;
          }
        } else {
          await Linking.openURL(url);
        }
        void TanqueTracking.setSetting(LAST_NAV_APP_KEY, app).catch(() => {});
        rememberRoute(normalized);
        return true;
      } catch (e) {
        Alert.alert(
          'Não foi possível abrir o mapa',
          e instanceof Error ? e.message : 'Verifique se o app de navegação está instalado.'
        );
        return false;
      }
    },
    [rememberRoute]
  );

  const confirmWaypointsFallback = useCallback(
    (app: NavigationApp, stopCount: number): Promise<'continue' | 'google' | 'cancel'> => {
      const note = waypointSupportNote(app, stopCount);
      if (!note) return Promise.resolve('continue');
      return new Promise((resolve) => {
        Alert.alert('Paradas no trajeto', note, [
          { text: 'Cancelar', style: 'cancel', onPress: () => resolve('cancel') },
          ...(app === 'waze'
            ? [{ text: 'Abrir no Waze (só destino)', onPress: () => resolve('continue') }]
            : []),
          { text: 'Usar Google Maps', onPress: () => resolve('google') },
        ]);
      });
    },
    []
  );

  const resolveRouteForApp = useCallback(
    async (place: RouteDestination, app: NavigationApp): Promise<{ app: NavigationApp; place: RouteDestination } | null> => {
      const stopCount = (place.waypoints ?? []).filter((w) => w.trim().length > 0).length;
      if (supportsWaypoints(app) || stopCount === 0) return { app, place };
      const decision = await confirmWaypointsFallback(app, stopCount);
      if (decision === 'cancel') return null;
      if (decision === 'google') return { app: 'google_maps', place };
      // continue with app but without waypoints (only Waze case meaningful)
      return { app, place: { destination: place.destination, waypoints: [] } };
    },
    [confirmWaypointsFallback]
  );

  const startDriveMode = useCallback(async () => {
    const dest = destination.trim();
    const stops = cleanWaypoints();
    if (!dest) {
      Alert.alert('Destino vazio', 'Informe um destino para traçar a rota.');
      return;
    }
    const resolved = await resolveRouteForApp({ destination: dest, waypoints: stops }, navApp);
    if (!resolved) return;
    setDriveBusy(true);
    try {
      const ready = await ensureTrackingReady();
      if (!ready) return;

      if (!status.isRunning) {
        Vibration.vibrate(35);
        await start();
        // aguarda um pouco para o service subir; start() já espera, mas reforça estado
        await new Promise((r) => setTimeout(r, 300));
      }

      await ensureOverlay();
      await openNavigation(resolved.place, resolved.app);
      refreshOverlay();
    } finally {
      setDriveBusy(false);
    }
  }, [cleanWaypoints, destination, ensureOverlay, ensureTrackingReady, navApp, openNavigation, refreshOverlay, resolveRouteForApp, start, status.isRunning]);

  const openMapOnly = useCallback(async () => {
    const dest = destination.trim();
    const stops = cleanWaypoints();
    if (!dest) {
      Alert.alert('Destino vazio', 'Informe um destino para abrir o mapa.');
      return;
    }
    const resolved = await resolveRouteForApp({ destination: dest, waypoints: stops }, navApp);
    if (!resolved) return;
    setDriveBusy(true);
    try {
      await openNavigation(resolved.place, resolved.app);
    } finally {
      setDriveBusy(false);
    }
  }, [cleanWaypoints, destination, navApp, openNavigation, resolveRouteForApp]);

  const applySavedRoute = useCallback((entry: SavedRoute) => {
    setDestination(entry.destination);
    setWaypoints(entry.waypoints);
  }, []);

  const addWaypoint = useCallback(() => {
    setWaypoints((prev) => [...prev, '']);
  }, []);

  const updateWaypoint = useCallback((index: number, value: string) => {
    setWaypoints((prev) => prev.map((w, i) => (i === index ? value : w)));
  }, []);

  const removeWaypoint = useCallback((index: number) => {
    setWaypoints((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const moveWaypoint = useCallback((index: number, dir: -1 | 1) => {
    setWaypoints((prev) => {
      const next = [...prev];
      const j = index + dir;
      if (j < 0 || j >= next.length) return prev;
      const tmp = next[index];
      next[index] = next[j];
      next[j] = tmp;
      return next;
    });
  }, []);

  const onToggleFavorite = useCallback((entry: SavedRoute) => {
    if (entry.favorite) {
      setRouteHistory((prev) => toggleFavorite(prev, entry.id));
      return;
    }
    Alert.prompt?.(
      'Salvar favorito',
      'Nome do favorito (opcional)',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Salvar',
          onPress: (name?: string) => {
            setRouteHistory((prev) => toggleFavorite(prev, entry.id, name));
          },
        },
      ],
      'plain-text',
      entry.name ?? entry.destination
    );
    // Alert.prompt não existe no Android; fallback simples:
    if (!Alert.prompt) {
      setRouteHistory((prev) => toggleFavorite(prev, entry.id));
    }
  }, []);

  const onRemoveSaved = useCallback((id: string) => {
    setRouteHistory((prev) => removeRoute(prev, id));
  }, []);

  const driveChecklist = [
    { key: 'tracking', label: 'Rastreamento', ok: status.isRunning },
    { key: 'overlay', label: 'Overlay sobre o mapa', ok: overlayGranted },
    { key: 'perms', label: 'Permissões do GPS', ok: missing.length === 0 },
  ];

  // Sem ScrollView aqui: cada rota ja rola dentro de <ScreenScroll>, e dois
  // ScrollViews na mesma direcao aninhados fazem o de dentro nao rolar.
  return (
    <View style={styles.content} testID="tracker-screen">
      <Card>
        <Text
          style={[
            styles.state,
            status.isRunning ? styles.stateOn : styles.stateOff,
          ]}
        >
          {status.isRunning ? 'GRAVANDO' : 'PARADO'}
        </Text>

        <View style={styles.liveRow}>
          <Metric label="Km nesta viagem" value={`${km.toFixed(3).replace('.', ',')} km`} />
          <Metric label="Tempo" value={timer} />
        </View>

        <View style={styles.speedRow}>
          <Text style={styles.speedLabel}>Velocidade</Text>
          <Text style={styles.speedValue}>{fmtSpeedKmh(status.currentSpeedMps)}</Text>
          <Text style={styles.speedHint}>tempo real (GPS)</Text>
        </View>

        <Text style={styles.meta}>
          fonte:{' '}
          {status.source === 'fused'
            ? 'Fused (Play Services)'
            : status.source === 'locationmanager'
              ? 'LocationManager'
              : '—'}
          {' • '}
          {status.acceptedPoints} aceitos / {status.rejectedPoints} descartados
        </Text>

        {/*
          Qualidade do sinal. Sem isto o erro era invisível: uma viagem fechava
          em 1,3 km e só aparecia que faltava 2,2 km quando o usuário comparava
          com o Maps depois. Aqui se vê que parte da distancia veio por linha
          reta dentro de um buraco de sinal.
        */}
        {status.gapEvents > 0 ? (
          <View style={styles.signalWarn}>
            <Text style={styles.signalWarnTitle}>
              Sinal instavel: {status.gapEvents}{' '}
              {status.gapEvents === 1 ? 'buraco' : 'buracos'} de sinal
            </Text>
            <Text style={styles.signalWarnText}>
              {fmtKm(status.estimatedMeters / 1000)} do total entraram por linha reta
              {status.distanceMeters > 0
                ? ` (${Math.round((status.estimatedMeters / status.distanceMeters) * 100)}%)`
                : ''}
              . E uma estimativa: nunca passa do real, mas ignora as curvas.
            </Text>
          </View>
        ) : null}

        {status.tripId ? (
          <Text style={styles.muted}>trecho {status.tripId.slice(0, 8)}</Text>
        ) : null}
      </Card>

      {status.lastError ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{status.lastError}</Text>
        </Card>
      ) : null}

      {/*
        Botao circular de gravar, no mesmo gesto do Strava: o GPS e o servico em
        primeiro plano so existem entre o play e o stop.
      */}
      <View style={styles.recordWrap}>
        <Pressable
          style={[styles.record, status.isRunning ? styles.recordOn : styles.recordOff]}
          onPress={toggleRecording}
          disabled={busy}
          testID="toggle-tracking"
          accessibilityRole="button"
          accessibilityLabel={status.isRunning ? 'Parar rastreamento' : 'Iniciar rastreamento'}
          accessibilityState={{ busy }}
        >
          {busy ? (
            <ActivityIndicator color={color.textOnAccent} />
          ) : (
            <Icon
              name={status.isRunning ? 'stop' : 'play'}
              size={38}
              color={color.textOnAccent}
            />
          )}
        </Pressable>
        <Text style={styles.recordCaption}>
          {status.isRunning
            ? 'Gravando. Toque para parar e salvar o trecho.'
            : 'GPS desligado. Toque para começar a gravar.'}
        </Text>
      </View>

      <Card title="Modo Dirigir">
        <Text style={styles.textBody}>
          Navegue no Maps/Waze e veja consumo e velocidade do TanqueCheio por cima, ao mesmo tempo.
          Partida: sua localização atual.
        </Text>
        {status.isRunning ? <Text style={styles.activeDrive}>Modo dirigir ativo</Text> : null}

        {/*
          Veículo do trecho. O rastreio grava no odômetro do veículo escolhido,
          então trocar aqui evita que a viagem da moto entre na conta do carro.
        */}
        <Pressable
          style={styles.vehiclePicker}
          onPress={() => setVehicleSheet(true)}
          accessibilityRole="button"
          accessibilityLabel={`Veículo ativo: ${activeVehicle?.name ?? 'nenhum'}. Trocar`}
          testID="drive-vehicle-picker"
        >
          <Text style={styles.muted}>Veículo</Text>
          <Text style={styles.vehiclePickerValue}>{activeVehicle?.name ?? 'Selecionar'}</Text>
        </Pressable>

        <TextField
          label="Destino"
          value={destination}
          onChangeText={setDestination}
          placeholder="(endereço ou lugar)"
          accessibilityLabel="Destino da navegação"
          testID="drive-destination"
          keyboardType="default"
        />

        <View style={styles.waypointsWrap}>
          <View style={styles.waypointsHeader}>
            <Text style={styles.muted}>Paradas (opcional)</Text>
            <Button label="+ Parada" variant="ghost" compact onPress={addWaypoint} testID="drive-add-stop" />
          </View>
          {waypoints.map((wp, index) => (
            <View key={`wp-${index}`} style={styles.waypointRow}>
              <View style={styles.waypointInput}>
                <TextField
                  value={wp}
                  onChangeText={(v) => updateWaypoint(index, v)}
                  placeholder={`Parada ${index + 1}`}
                  accessibilityLabel={`Parada ${index + 1}`}
                  testID={`drive-waypoint-${index}`}
                  keyboardType="default"
                />
              </View>
              <Pressable
                style={styles.waypointAction}
                onPress={() => moveWaypoint(index, -1)}
                accessibilityRole="button"
                accessibilityLabel={`Mover parada ${index + 1} para cima`}
              >
                <Text style={styles.waypointActionText}>↑</Text>
              </Pressable>
              <Pressable
                style={styles.waypointAction}
                onPress={() => moveWaypoint(index, 1)}
                accessibilityRole="button"
                accessibilityLabel={`Mover parada ${index + 1} para baixo`}
              >
                <Text style={styles.waypointActionText}>↓</Text>
              </Pressable>
              <Pressable
                style={styles.waypointAction}
                onPress={() => removeWaypoint(index)}
                accessibilityRole="button"
                accessibilityLabel={`Remover parada ${index + 1}`}
              >
                <Text style={styles.waypointActionText}>×</Text>
              </Pressable>
            </View>
          ))}
          {waypoints.some((w) => w.trim().length > 0) && navApp !== 'google_maps' ? (
            <Text style={styles.warnHint}>
              Paradas completas funcionam no Google Maps. No Waze/Outro o link abre só o destino.
            </Text>
          ) : null}
        </View>

        <View style={styles.appPicker}>
          <Text style={styles.muted}>Abrir com</Text>
          <View style={styles.appOptions}>
            {NAVIGATION_APPS.map((app) => {
              const selected = navApp === app;
              return (
                <Pressable
                  key={app}
                  style={[styles.appOption, selected && styles.appOptionSelected]}
                  onPress={() => setNavApp(app)}
                  accessibilityRole="button"
                  accessibilityLabel={`Selecionar ${navigationAppLabel(app)}`}
                  accessibilityState={{ selected }}
                  testID={`drive-app-${app}`}
                >
                  <Text style={[styles.appOptionText, selected && styles.appOptionTextSelected]}>
                    {navigationAppLabel(app)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Button
          label={driveBusy ? 'Preparando...' : 'Ir (iniciar e navegar)'}
          onPress={() => void startDriveMode()}
          disabled={busy || driveBusy}
          busy={driveBusy}
          testID="drive-go"
          accessibilityHint="Inicia o rastreamento, liga o overlay e abre a navegação"
        />

        <Button
          label="Abrir só o mapa"
          variant="ghost"
          compact
          onPress={() => void openMapOnly()}
          disabled={driveBusy}
          testID="drive-open-map"
        />

        <View style={styles.checklist}>
          {driveChecklist.map((item) => (
            <Text key={item.key} style={[styles.checkItem, item.ok ? styles.ok : styles.nok]}>
              {item.ok ? 'OK' : '•'} {item.label}
            </Text>
          ))}
        </View>

        {!overlayGranted ? (
          <Text style={styles.muted}>
            Overlay não concedido: o TanqueCheio não vai aparecer por cima do mapa. Você pode conceder em
            &quot;Overlay (flutuante)&quot; no Painel.
          </Text>
        ) : null}
        {missing.length > 0 ? (
          <Text style={styles.muted}>
            Há permissões pendentes. O botão &quot;Ir&quot; vai te guiar para ajustar.
          </Text>
        ) : null}

        {routeHistory.length > 0 ? (
          <View style={styles.historyWrap}>
            <Text style={styles.muted}>Recentes / favoritos</Text>
            {routeHistory
              .slice()
              .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.savedAt - a.savedAt)
              .slice(0, 12)
              .map((entry) => (
                <View key={entry.id} style={styles.historyItem}>
                  <Pressable
                    style={styles.historyMain}
                    onPress={() => applySavedRoute(entry)}
                    accessibilityRole="button"
                    accessibilityLabel={`Usar rota ${routeLabel(entry)}`}
                  >
                    <Text style={styles.historyTitle} numberOfLines={1}>
                      {entry.favorite ? '★ ' : ''}{routeLabel(entry)}
                    </Text>
                    <Text style={styles.historySub} numberOfLines={1}>
                      {entry.destination}{entry.waypoints.length ? ` → ${entry.waypoints.join(' → ')}` : ''}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.historyAction}
                    onPress={() => onToggleFavorite(entry)}
                    accessibilityRole="button"
                    accessibilityLabel={entry.favorite ? 'Remover favorito' : 'Favoritar rota'}
                  >
                    <Text style={styles.historyActionText}>{entry.favorite ? '★' : '☆'}</Text>
                  </Pressable>
                  <Pressable
                    style={styles.historyAction}
                    onPress={() => onRemoveSaved(entry.id)}
                    accessibilityRole="button"
                    accessibilityLabel="Remover da lista"
                  >
                    <Text style={styles.historyActionText}>×</Text>
                  </Pressable>
                </View>
              ))}
          </View>
        ) : null}
      </Card>

      {isAndroid ? (
        <Card title="Permissões">
          {loadingPerms ? <Text style={styles.muted}>verificando...</Text> : null}

          {steps.map((step) => (
            <View key={step.key} style={styles.step}>
              <Text
                style={[styles.stepLabel, step.granted ? styles.ok : styles.nok]}
              >
                {step.granted ? 'OK  ' : 'FALTA'} {step.label}
              </Text>
              {!step.granted ? (
                <Text style={styles.muted}>{step.explanation}</Text>
              ) : null}
              {!step.granted && step.key === 'foreground' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Conceder"
                    compact
                    onPress={async () => {
                      await requestForeground();
                      await reloadPerms();
                    }}
                    accessibilityLabel={`Conceder permissão: ${step.label}`}
                  />
                </View>
              ) : null}
              {!step.granted && step.key === 'background' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Permitir sempre"
                    compact
                    onPress={async () => {
                      await requestBackground();
                      await reloadPerms();
                    }}
                    accessibilityLabel={`Permitir sempre: ${step.label}`}
                  />
                </View>
              ) : null}
              {!step.granted && step.key === 'services' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Abrir GPS"
                    compact
                    onPress={openLocationSettings}
                    accessibilityLabel="Abrir configurações de localização"
                  />
                </View>
              ) : null}
              {!step.granted && step.key === 'notifications' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Permitir"
                    compact
                    onPress={async () => {
                      await requestNotifications();
                      // O dialog do Android resolve depois; damos um instante e
                      // relemos o estado real em vez de assumir sucesso.
                      setTimeout(() => void reloadPerms(), 800);
                    }}
                    accessibilityLabel={`Permitir notificações: ${step.label}`}
                  />
                </View>
              ) : null}
              {step.key === 'battery' ? (
                <View style={styles.stepActions}>
                  <Button
                    label="Isentar o app"
                    compact
                    onPress={openBatteryOptimizationSettings}
                    accessibilityLabel="Abrir configurações de isentar app da otimização de bateria"
                  />
                </View>
              ) : null}
            </View>
          ))}

          {missing.length === 0 ? (
            <Text style={styles.ok}>Todas as permissões liberadas.</Text>
          ) : null}

          <Button
            label="Bateria: isentar o app (essencial no Samsung/Xiaomi)"
            variant="ghost"
            onPress={openBatteryOptimizationSettings}
          />
        </Card>
      ) : null}

      <Button label="Atualizar estado" variant="ghost" onPress={refresh} />

      <Sheet visible={vehicleSheet} title="Trocar veículo" onClose={() => setVehicleSheet(false)}>
        <Text style={styles.textBody}>
          Selecione o veículo do rastreamento. Odômetro e consumo passam a contar para ele.
        </Text>
        {vehicles.map((v) => {
          const selected = activeVehicle?.id === v.id;
          return (
            <Pressable
              key={v.id}
              style={[styles.vehicleSelect, selected && styles.vehicleSelectActive]}
              onPress={() => {
                void setActiveVehicle(v.id);
                setVehicleSheet(false);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Usar ${v.name}`}
              disabled={status.isRunning && !selected}
            >
              <Text style={styles.vehicleSelectName}>{selected ? '● ' : '○ '}{v.name}</Text>
              <Text style={styles.muted}>
                {String(v.type)} • {v.tankCapacityLiters} L • {v.initialKmPerLiter} km/L
              </Text>
            </Pressable>
          );
        })}
        {vehicles.length === 0 ? (
          <Text style={styles.muted}>Nenhum veículo cadastrado. Crie um em Calibrar.</Text>
        ) : null}
        {status.isRunning ? (
          <Text style={styles.warnHint}>Pare o rastreamento antes de trocar de veículo.</Text>
        ) : null}
      </Sheet>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  state: { fontSize: 13, fontWeight: '800', letterSpacing: 1.5, marginBottom: spacing.xs },
  stateOn: { color: color.good },
  stateOff: { color: color.textMuted },
  liveRow: { flexDirection: 'row', gap: spacing.lg },
  metric: { flex: 1, gap: 2 },
  metricLabel: { color: color.textMuted, fontSize: 12 },
  metricValue: { color: color.text, fontSize: 28, fontWeight: '800' },
  speedRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
    alignItems: 'flex-start',
  },
  speedLabel: { color: color.textMuted, fontSize: 12 },
  speedValue: { color: color.text, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  speedHint: { color: color.textFaint, fontSize: 11 },
  meta: { color: color.textBody, fontSize: 13 },
  muted: { color: color.textMuted, fontSize: 12 },
  textBody: { color: color.textBody, fontSize: 13, lineHeight: 18 },
  errorCard: { backgroundColor: color.surfaceBad, borderWidth: 1, borderColor: color.bad },
  errorText: { color: color.bad, fontSize: 13 },
  signalWarn: {
    backgroundColor: color.surfaceWarn,
    borderWidth: 1,
    borderColor: color.warn,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  signalWarnTitle: { color: color.warn, fontSize: 13, fontWeight: '700' },
  signalWarnText: { color: color.textBody, fontSize: 12 },
  recordWrap: { alignItems: 'center', gap: spacing.md },
  record: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
  },
  recordOff: { backgroundColor: color.surface, borderColor: color.recordIdle },
  recordOn: { backgroundColor: color.recordActive, borderColor: color.bad },
  recordCaption: { color: color.textMuted, fontSize: 13, textAlign: 'center' },
  appPicker: { gap: spacing.sm },
  appOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  appOption: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surfaceAlt,
  },
  appOptionSelected: {
    borderColor: color.accent,
    backgroundColor: color.surfaceAlt,
  },
  appOptionText: { color: color.textMuted, fontSize: 13, fontWeight: '600' },
  appOptionTextSelected: { color: color.text },
  checklist: { gap: 4, marginTop: spacing.xs },
  checkItem: { fontSize: 12, fontWeight: '600' },
  activeDrive: { color: color.good, fontSize: 12, fontWeight: '700' },
  waypointsWrap: { gap: spacing.sm },
  waypointsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  waypointRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  waypointInput: { flex: 1 },
  waypointAction: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surfaceAlt,
  },
  waypointActionText: { color: color.textBody, fontSize: 16, fontWeight: '700' },
  warnHint: { color: color.warn, fontSize: 12 },
  historyWrap: { gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border },
  historyItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  historyMain: { flex: 1, gap: 2, paddingVertical: spacing.xs },
  historyTitle: { color: color.text, fontSize: 13, fontWeight: '600' },
  historySub: { color: color.textMuted, fontSize: 11 },
  historyAction: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: color.border,
  },
  historyActionText: { color: color.textBody, fontSize: 15, fontWeight: '700' },
  vehiclePicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surfaceAlt,
  },
  vehiclePickerValue: { color: color.text, fontSize: 15, fontWeight: '700' },
  vehicleSelect: {
    gap: 2,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surfaceAlt,
  },
  vehicleSelectActive: { borderColor: color.accent },
  vehicleSelectName: { color: color.text, fontSize: 15, fontWeight: '700' },
  step: { gap: spacing.xs, paddingVertical: spacing.sm },
  stepLabel: { fontSize: 13, fontWeight: '600' },
  ok: { color: color.good },
  nok: { color: color.warn },
  stepActions: { flexDirection: 'row', flexWrap: 'wrap' },
});