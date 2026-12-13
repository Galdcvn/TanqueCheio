import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import TanqueTracking from '../../modules/tanque-tracking';
import {
  getPermissionSteps,
  isAndroid,
  openBatteryOptimizationSettings,
  openLocationSettings,
  requestBackground,
  requestForeground,
  requestNotifications,
} from '../permissions';
import type { PermissionStep } from '../permissions';
import { color, spacing } from '../theme';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

/**
 * Checklist de permissões do Android, movido do modo Dirigir para
 * Configurações. O Dirigir continua sabendo o que falta, mas não repete a
 * lista inteira no meio do fluxo de navegação.
 */
export function PermissionsCard() {
  const [steps, setSteps] = useState<PermissionStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [overlayGranted, setOverlayGranted] = useState(false);

  const refreshOverlay = useCallback(() => {
    try {
      setOverlayGranted(TanqueTracking.hasOverlayPermission());
    } catch {
      setOverlayGranted(false);
    }
  }, []);

  const reloadPerms = useCallback(async () => {
    const next = await getPermissionSteps();
    setSteps(next);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reloadPerms();
      refreshOverlay();
    }, [reloadPerms, refreshOverlay])
  );

  const missing = steps.filter((s) => !s.granted);

  return (
    <Card title="Permissões">
      {!isAndroid ? (
        <Text style={styles.hint}>
          No iOS, localização e notificações são ajustadas em Ajustes do aparelho.
        </Text>
      ) : (
        <>
          {loading ? <Text style={styles.muted}>verificando...</Text> : null}

          {steps.map((step) => (
            <View key={step.key} style={styles.step}>
              <Text style={[styles.stepLabel, step.granted ? styles.ok : styles.nok]}>
                {step.granted ? 'OK  ' : 'FALTA'} {step.label}
              </Text>
              {!step.granted ? <Text style={styles.muted}>{step.explanation}</Text> : null}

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
                      // O dialog do Android resolve depois; relemos o estado real.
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
                    accessibilityLabel="Abrir configurações para isentar o app da otimização de bateria"
                  />
                </View>
              ) : null}
            </View>
          ))}

          {!loading && missing.length === 0 ? (
            <Text style={styles.ok}>Todas as permissões liberadas.</Text>
          ) : null}

          <Button
            label="Bateria: isentar o app (essencial no Samsung/Xiaomi)"
            variant="ghost"
            onPress={openBatteryOptimizationSettings}
          />

          <View style={styles.overlayBlock}>
            <Text style={styles.overlayTitle}>Overlay sobre outros apps</Text>
            <Text style={styles.muted}>
              Permissão: {overlayGranted ? 'concedida' : 'não concedida'}. O overlay mostra o
              combustível por cima do mapa durante a navegação.
            </Text>
            <Button
              label={overlayGranted ? 'Atualizar status' : 'Pedir permissão de overlay'}
              variant="ghost"
              compact
              onPress={() => {
                if (overlayGranted) {
                  refreshOverlay();
                  return;
                }
                void TanqueTracking.requestOverlayPermission()
                  .then(() => refreshOverlay())
                  .catch(() => refreshOverlay());
              }}
            />
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  hint: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  muted: { color: color.textMuted, fontSize: 12 },
  step: { gap: spacing.xs, paddingVertical: spacing.sm },
  stepLabel: { fontSize: 13, fontWeight: '600' },
  stepActions: { flexDirection: 'row', flexWrap: 'wrap' },
  ok: { color: color.good },
  nok: { color: color.warn },
  overlayBlock: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
  },
  overlayTitle: { color: color.text, fontSize: 14, fontWeight: '700' },
});
