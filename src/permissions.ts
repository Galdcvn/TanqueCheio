import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import TanqueTracking from '../modules/tanque-tracking';

export type PermissionStep = {
  key: 'foreground' | 'background' | 'services' | 'notifications' | 'battery';
  granted: boolean;
  label: string;
  explanation: string;
  /** Botao opcional: nem toda falta de permissao tem acao via Intent. */
  action?: 'open-services' | 'open-battery' | 'open-app';
  actionLabel?: string;
};

export const isAndroid = Platform.OS === 'android';
export const packageId = Application.applicationId ?? '';

/** Localizacao ativada no sistema? (checagem de servicos, nao de permissao) */
export async function isLocationServiceEnabled(): Promise<boolean> {
  try {
    return await Location.hasServicesEnabledAsync();
  } catch {
    return false;
  }
}

/**
 * No Android 13+ o POST_NOTIFICATIONS e uma permissao de verdade. Sem ela o
 * foreground service continua rodando, mas o usuario nao ve a notificacao fixa
 * nem o alerta de reserva. delegated de leitura/pedido fica no modulo Kotlin
 * porque expo-location cobre apenas localizacao.
 */
async function getNotificationGranted(): Promise<boolean> {
  if (!isAndroid) return true;
  try {
    return TanqueTracking.hasNotificationPermission();
  } catch {
    // Módulo nativo ainda não carregado (ex.: web): nao travamos a tela.
    return true;
  }
}

export async function requestNotifications(): Promise<boolean> {
  if (!isAndroid) return true;
  try {
    await TanqueTracking.requestNotificationPermission();
    // O pedido e assincrono: o resultado so chega no callback do Android.
    // few segundos depois a UI relê hasNotificationPermission().
    return TanqueTracking.hasNotificationPermission();
  } catch {
    return false;
  }
}

export async function getPermissionSteps(): Promise<PermissionStep[]> {
  const foreground = await Location.getForegroundPermissionsAsync();
  const services = await isLocationServiceEnabled();
  const notifications = await getNotificationGranted();

  let backgroundGranted = false;
  if (foreground.granted) {
    const background = await Location.getBackgroundPermissionsAsync();
    backgroundGranted = background.granted;
  }

  const steps: PermissionStep[] = [
    {
      key: 'foreground',
      granted: foreground.granted,
      label: 'Localização (app aberto)',
      explanation: 'Base para medir a distância percorrida.',
    },
    {
      key: 'background',
      granted: backgroundGranted,
      label: 'Localização em segundo plano',
      explanation:
        'O Android exige o "Permitir o tempo todo". Sem isso o rastreamento para quando a tela bloqueia.',
      action: 'open-app',
      actionLabel: 'Abrir permissão',
    },
    {
      key: 'services',
      granted: services,
      label: 'GPS ligado no sistema',
      explanation: 'Ative a localização nas Configurações do aparelho.',
      action: 'open-services',
      actionLabel: 'Abrir GPS',
    },
    {
      key: 'notifications',
      granted: notifications,
      label: 'Notificações',
      explanation:
        'Mostram o rastreamento em andamento e o alerta de tanque na reserva.',
    },
    {
      key: 'battery',
      // Nao da para ler o estado de otimizacao de bateria pelo modulo; a UI
      // sempre mostra o atalho porqueSamsung/Xiaomi matam o service sem isso.
      granted: true,
      label: 'Bateria (Samsung/Xiaomi)',
      explanation:
        'Fabricantes derrubam o rastreamento se o app entrar em "economia de bateria". Isente o app.',
      action: 'open-battery',
      actionLabel: 'Isentar o app',
    },
  ];

  return isAndroid ? steps : [];
}

export async function requestForeground(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  const asked = await Location.requestForegroundPermissionsAsync();
  return asked.granted;
}

export async function requestBackground(): Promise<boolean> {
  const current = await Location.getBackgroundPermissionsAsync();
  if (current.granted) return true;
  const asked = await Location.requestBackgroundPermissionsAsync();
  return asked.granted;
}

export async function openLocationSettings(): Promise<void> {
  if (!isAndroid) return;
  await IntentLauncher.startActivityAsync(
    IntentLauncher.ActivityAction.LOCATION_SOURCE_SETTINGS
  );
}

/** Samsung/Xiaomi/Motorola matam o foreground service sem isencao de bateria. */
export async function openBatteryOptimizationSettings(): Promise<void> {
  if (!isAndroid) return;
  await IntentLauncher.startActivityAsync(
    IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS
  );
}

export async function openAppSettings(): Promise<void> {
  if (!isAndroid) return;
  await IntentLauncher.startActivityAsync(
    IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS,
    { data: `package:${packageId}` }
  );
}

export async function openAppNotificationSettings(): Promise<void> {
  if (!isAndroid) return;
  await IntentLauncher.startActivityAsync(
    IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS,
    { extra: { 'android.provider.extra.APP_PACKAGE': packageId } }
  );
}
