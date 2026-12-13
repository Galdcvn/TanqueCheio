import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Veiculos from '../../screens/Veiculos';

export default function VeiculosRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="Veículos"
      subtitle="Escolha o veículo ativo e ajuste os números dele"
      onRefresh={reload}
    >
      <Veiculos />
    </ScreenScroll>
  );
}
