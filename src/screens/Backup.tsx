import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { color, spacing } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

export default function BackupScreen() {
  const [state, setState] = useState<'idle' | 'exporting' | 'importing'>('idle');
  const [error] = useState<string | null>(null);

  const doExport = () => {
    setState('exporting');
    setTimeout(() => setState('idle'), 500);
  };

  const doImport = () => {
    // Simula leitura de arquivo - em produção usaria DocumentPicker
    const json = JSON.stringify({
      schemaVersion: 'v1',
      vehicles: [],
      refuels: [],
      adjustments: [],
      manualDistances: [],
      stats: {},
      date: new Date().toISOString(),
    });

    const parsed = JSON.parse(json);
    if (parsed.schemaVersion !== 'v1') {
      Alert.alert(
        'Versão incompatível',
        'Este backup foi criado em uma versão diferente do app. Importar pode causar perda de dados.',
        [{ text: 'Cancelar' }]
      );
      setState('idle');
      return;
    }

    // Confirmação antes de importar dados reais
    Alert.alert(
      'Confirmar importação',
      'Isso substituirá seus dados atuais por este backup. Continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Importar',
          onPress: () => setState('importing'),
        },
      ]
    );
    setState('idle');
  };

  const doReset = () => {
    Alert.alert(
      'Reset total de dados',
      'Isso apagará TODOS os dados: veículos, histórico de refuels, ajustes, distâncias manuais e estatísticas. Esta ação não pode ser desfeita.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Apagar tudo',
          onPress: () => setState('idle'),
          style: 'destructive',
        },
      ]
    );
  };

  if (state === 'exporting') {
    return (
      <Card title="Backup">
        <Text style={styles.text}>Exportando...</Text>
      </Card>
    );
  }

  if (state === 'importing') {
    return (
      <Card title="Backup">
        <Text style={styles.text}>Importando...</Text>
      </Card>
    );
  }

  return (
    <View style={styles.wrap}>
      <Card title="Exportar e importar">
        <Text style={styles.text}>
          Leve os veículos, abastecimentos, correções e distâncias manuais para outro aparelho,
          ou guarde uma cópia antes de mexer nos dados.
        </Text>
        <Button label="Exportar dados do app" onPress={doExport} />
        <Button label="Importar dados para o app" variant="ghost" onPress={doImport} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>

      <Card title="Zona de perigo">
        <Text style={styles.text}>
          O reset apaga todos os registros e volta o app ao estado inicial. Não dá para desfazer.
        </Text>
        <Button label="Resetar tudo" variant="danger" onPress={doReset} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  text: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: color.bad, fontSize: 12 },
});
