import { useState } from 'react';
import { Alert, View, StyleSheet, Text } from 'react-native';

export default function BackupScreen() {
  const [state, setState] = useState<'idle' | 'exporting' | 'importing'>('idle');
  const [error, setError] = useState<string | null>(null);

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

  if (state === 'idle') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.textBody}>Backup e Restauração</Text>
        <View style={styles.actions}>
          <Text onPress={doExport}>Exportar</Text>
          <Text onPress={doImport}>Importar</Text>
          <Text onPress={doReset} style={styles.link}>Resetar tudo</Text>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  if (state === 'exporting') {
    return <View style={styles.wrap}><Text>Exportando...</Text></View>;
  }

  if (state === 'importing') {
    return <View style={styles.wrap}><Text>Importando...</Text></View>;
  }

  return null;
}

const styles = StyleSheet.create({
  wrap: { gap: 12, padding: 12 },
  textBody: { color: '#8b93a1', fontSize: 12 },
  actions: { gap: 12, marginTop: 12 },
  link: { color: '#1e88e5', cursor: 'pointer' },
  error: { color: '#e02a55', marginTop: 12 },
});
