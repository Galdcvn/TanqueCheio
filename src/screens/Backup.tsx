import { useState } from 'react';
import { View, StyleSheet, Text } from 'react-native';

export default function BackupScreen() {
  const [state, setState] = useState<'idle' | 'exporting' | 'importing'>('idle');
  const [error, setError] = useState<string | null>(null);

  const doExport = () => {
    setState('exporting');
    setTimeout(() => setState('idle'), 500);
  };

  const doImport = () => {
    setState('importing');
    setTimeout(() => setState('idle'), 500);
  };

  const doReset = () => {
    setState('idle');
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
