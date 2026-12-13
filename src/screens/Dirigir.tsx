import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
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
  openAppNotificationSettings,
  openAppSettings,
  openLocationSettings,
  requestBackground,
  requestForeground,
  requestNotifications,
} from '../permissions';
import type { PermissionStep } from '../permissions';
import { useTracking } from '../tracking/useTracking';
import { useFuel } from '../fuel/FuelContext';
import { color, radius, spacing } from '../theme';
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
import Trips from './Trips';

const LAST_NAV_APP_KEY = 'drive.lastNavApp';
const ROUTE_HISTORY_KEY = 'drive.routeHistory';
const ORIGIN_KEY = 'drive.origin';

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

/**
 * Tela Dirigir: navegação assistida e o histórico de trechos que antes ficava
 * na aba Trechos. O rastreio em si (iniciar/parar) fica no Rastreio rápido do
 * Painel; aqui o foco é "para onde ir".
 */
export default function Dirigir() {
  const { status, busy, start } = useTracking();
  const { activeVehicle, vehicles, setActiveVehicle, setNotice } = useFuel();
  const [steps, setSteps] = useState<PermissionStep[]>([]);
  const [origin, setOrigin] = useState('');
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
  const [overlayBusy, setOverlayBusy] = useState(false);
  const [vehicleSheet, setVehicleSheet] = useState(false);

  const reloadPerms = useCallback(async () => {
    const next = await getPermissionSteps();
    setSteps(next);
  }, []);

  const refreshOverlay = useCallback(() => {
    try {
      setOverlayGranted(TanqueTracking.hasOverlayPermission());
    } catch {
      setOverlayGranted(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reloadPerms();
      refreshOverlay();
    }, [reloadPerms, refreshOverlay])
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [savedApp, savedOrigin] = await Promise.all([
          TanqueTracking.getSetting(LAST_NAV_APP_KEY),
          TanqueTracking.getSetting(ORIGIN_KEY),
        ]);
        if (cancelled) return;
        if (isNavigationApp(savedApp)) setNavApp(savedApp);
        if (savedOrigin) setOrigin(savedOrigin);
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
    void TanqueTracking.setSetting(ROUTE_HISTORY_KEY, serializeRouteHistory(routeHistory)).catch(
      () => {}
    );
  }, [historyLoaded, routeHistory]);

  const missing = steps.filter((s) => !s.granted);

  const persistOrigin = useCallback(() => {
    void TanqueTracking.setSetting(ORIGIN_KEY, origin.trim()).catch(() => {});
  }, [origin]);

  const ensureTrackingReady = useCallback(async (): Promise<boolean> => {
    const currentSteps = await getPermissionSteps();
    setSteps(currentSteps);
    const missingNow = currentSteps.filter((s) => !s.granted);
    if (missingNow.length === 0) return true;

    const first = missingNow[0];
    const action = stepAction(first);
    Alert.alert('Ajuste necessário antes de dirigir', `${first.label}: ${first.explanation}`, [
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
    ]);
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
      return false;
    }
    try {
      await TanqueTracking.startOverlay();
      return true;
    } catch (e) {
      console.warn('[drive] overlay start failed', e);
      return false;
    }
  }, []);

  const cleanWaypoints = useCallback(
    () => waypoints.map((w) => w.trim()).filter((w) => w.length > 0),
    [waypoints]
  );

  const rememberRoute = useCallback((place: RouteDestination) => {
    setRouteHistory((prev) => recordRoute(prev, place, Date.now()));
  }, []);

  const openNavigation = useCallback(
    async (place: RouteDestination, app: NavigationApp): Promise<boolean> => {
      const normalized: RouteDestination = {
        destination: place.destination.trim(),
        waypoints: (place.waypoints ?? []).map((w) => w.trim()).filter((w) => w.length > 0),
        origin: place.origin?.trim() || undefined,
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
        persistOrigin();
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
    [persistOrigin, rememberRoute]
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
    async (
      place: RouteDestination,
      app: NavigationApp
    ): Promise<{ app: NavigationApp; place: RouteDestination } | null> => {
      const stopCount = (place.waypoints ?? []).filter((w) => w.trim().length > 0).length;
      if (supportsWaypoints(app) || stopCount === 0) return { app, place };
      const decision = await confirmWaypointsFallback(app, stopCount);
      if (decision === 'cancel') return null;
      if (decision === 'google') return { app: 'google_maps', place };
      // continue with app but without waypoints (only Waze case meaningful)
      return {
        app,
        place: { destination: place.destination, waypoints: [], origin: place.origin },
      };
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
    const resolved = await resolveRouteForApp(
      { destination: dest, waypoints: stops, origin: origin.trim() || undefined },
      navApp
    );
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
  }, [
    cleanWaypoints,
    destination,
    ensureOverlay,
    ensureTrackingReady,
    navApp,
    openNavigation,
    origin,
    refreshOverlay,
    resolveRouteForApp,
    start,
    status.isRunning,
  ]);

  const openMapOnly = useCallback(async () => {
    const dest = destination.trim();
    const stops = cleanWaypoints();
    if (!dest) {
      Alert.alert('Destino vazio', 'Informe um destino para abrir o mapa.');
      return;
    }
    const resolved = await resolveRouteForApp(
      { destination: dest, waypoints: stops, origin: origin.trim() || undefined },
      navApp
    );
    if (!resolved) return;
    setDriveBusy(true);
    try {
      await openNavigation(resolved.place, resolved.app);
    } finally {
      setDriveBusy(false);
    }
  }, [cleanWaypoints, destination, navApp, openNavigation, origin, resolveRouteForApp]);

  const startOverlay = useCallback(async () => {
    setOverlayBusy(true);
    try {
      await TanqueTracking.startOverlay();
      refreshOverlay();
      setNotice('Overlay iniciado.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível iniciar o overlay.');
      refreshOverlay();
    } finally {
      setOverlayBusy(false);
    }
  }, [refreshOverlay, setNotice]);

  const stopOverlay = useCallback(async () => {
    setOverlayBusy(true);
    try {
      await TanqueTracking.stopOverlay();
      setNotice('Overlay parado.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Não foi possível parar o overlay.');
    } finally {
      setOverlayBusy(false);
    }
  }, [setNotice]);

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

  return (
    <View style={styles.content} testID="tracker-screen">
      <Card title="Modo Dirigir">
        <Text style={styles.textBody}>
          Navegue no Maps/Waze e veja consumo e velocidade do TanqueCheio por cima, ao mesmo
          tempo.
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
          label="Partida"
          value={origin}
          onChangeText={setOrigin}
          placeholder="Sua localização atual"
          accessibilityLabel="Partida da navegação"
          testID="drive-origin"
          keyboardType="default"
        />
        <Text style={styles.hint}>
          Deixe em branco para usar sua localização atual como partida.
        </Text>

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
            <Button
              label="+ Adicionar parada"
              variant="ghost"
              compact
              onPress={addWaypoint}
              testID="drive-add-stop"
            />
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
              Paradas completas funcionam no Google Maps. No Waze/Outro o link abre só o
              destino.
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
          label={driveBusy ? 'Preparando...' : 'Iniciar e navegar'}
          onPress={() => void startDriveMode()}
          disabled={busy || driveBusy}
          busy={driveBusy}
          testID="drive-go"
          accessibilityHint="Inicia o rastreamento, liga o overlay e abre a navegação"
        />

        <Button
          label="Abrir mapa"
          variant="ghost"
          compact
          onPress={() => void openMapOnly()}
          disabled={driveBusy}
          testID="drive-open-map"
        />

        <View style={styles.row}>
          <Button
            label="Mostrar overlay"
            compact
            onPress={() => void startOverlay()}
            disabled={overlayBusy || !overlayGranted}
            style={styles.flexButton}
          />
          <Button
            label="Esconder overlay"
            variant="ghost"
            compact
            onPress={() => void stopOverlay()}
            disabled={overlayBusy}
            style={styles.flexButton}
          />
        </View>

        <View style={styles.checklist}>
          {driveChecklist.map((item) => (
            <Text key={item.key} style={[styles.checkItem, item.ok ? styles.ok : styles.nok]}>
              {item.ok ? 'OK' : '•'} {item.label}
            </Text>
          ))}
        </View>

        {!overlayGranted ? (
          <Text style={styles.muted}>
            Overlay não concedido: o TanqueCheio não vai aparecer por cima do mapa. Conceda a
            permissão em Configurações.
          </Text>
        ) : null}
        {missing.length > 0 ? (
          <Text style={styles.muted}>
            Há permissões pendentes. O botão &quot;Iniciar e navegar&quot; vai te guiar para
            ajustar.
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
                      {entry.favorite ? '★ ' : ''}
                      {routeLabel(entry)}
                    </Text>
                    <Text style={styles.historySub} numberOfLines={1}>
                      {entry.destination}
                      {entry.waypoints.length ? ` → ${entry.waypoints.join(' → ')}` : ''}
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

      <Trips />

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
              <Text style={styles.vehicleSelectName}>
                {selected ? '● ' : '○ '}
                {v.name}
              </Text>
              <Text style={styles.muted}>
                {String(v.type)} • {v.tankCapacityLiters} L • {v.initialKmPerLiter} km/L
              </Text>
            </Pressable>
          );
        })}
        {vehicles.length === 0 ? (
          <Text style={styles.muted}>Nenhum veículo cadastrado. Crie um na aba Veículos.</Text>
        ) : null}
        {status.isRunning ? (
          <Text style={styles.warnHint}>Pare o rastreamento antes de trocar de veículo.</Text>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  muted: { color: color.textMuted, fontSize: 12 },
  textBody: { color: color.textBody, fontSize: 13, lineHeight: 18 },
  hint: { color: color.textMuted, fontSize: 11, lineHeight: 16 },
  activeDrive: { color: color.good, fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  flexButton: { flexGrow: 1, flexBasis: 140 },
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
  waypointsWrap: { gap: spacing.sm },
  waypointsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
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
  historyWrap: {
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
  },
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
  ok: { color: color.good },
  nok: { color: color.warn },
});
