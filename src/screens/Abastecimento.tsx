import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { useFuel } from '../fuel/FuelContext';
import { parseDecimal } from '../fuel/format';
import { color, spacing, touchTarget } from '../theme';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TextField } from '../components/ui/TextField';
import { RefuelHistory } from '../components/RefuelHistory';

/**
 * Abastecimento: o formulário que antes ficava no topo do Painel agora tem
 * sua própria tela, com o histórico logo abaixo.
 */
export default function Abastecimento() {
  const { addRefuel, setNotice } = useFuel();

  const [liters, setLiters] = useState('');
  const [totalCost, setTotalCost] = useState('');
  const [isFull, setIsFull] = useState(true);

  const submitRefuel = () => {
    const v = parseDecimal(liters);
    if (!Number.isFinite(v)) {
      setNotice('Valor de litros inválido.');
      return;
    }
    const costRaw = totalCost.trim() === '' ? null : parseDecimal(totalCost);
    if (costRaw !== null && (!Number.isFinite(costRaw) || costRaw < 0)) {
      setNotice('Valor pago inválido.');
      return;
    }
    setLiters('');
    setTotalCost('');
    void addRefuel(v, isFull, costRaw);
  };

  return (
    <View style={styles.wrap}>
      <Card title="Abastecer">
        <TextField
          value={liters}
          onChangeText={setLiters}
          placeholder="litros colocados (ex.: 8,5)"
          accessibilityLabel="Litros colocados"
          testID="refuel-liters"
        />
        <TextField
          value={totalCost}
          onChangeText={setTotalCost}
          placeholder="valor pago em R$ (ex.: 42,50) — opcional"
          accessibilityLabel="Valor pago em reais"
          testID="refuel-cost"
        />
        <View style={styles.switchRow}>
          <Text style={styles.text}>Encheu o tanque</Text>
          <Switch
            value={isFull}
            onValueChange={setIsFull}
            accessibilityLabel="Encheu o tanque"
          />
        </View>
        <Button label="Registrar abastecimento" onPress={submitRefuel} testID="refuel-submit" />
        <Text style={styles.hint}>
          &quot;Encheu o tanque&quot; é o único jeito de calibrar o consumo. Abastecimento
          parcial apenas soma ao nível estimado.
        </Text>
      </Card>

      <RefuelHistory title="Histórico de abastecimentos" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  text: { color: color.textBody, fontSize: 14 },
  hint: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: touchTarget,
  },
});
