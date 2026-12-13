import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Abastecimento from '../../screens/Abastecimento';

export default function AbastecimentoRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="Abastecimento"
      subtitle="Registre o que entrou no tanque e revise o histórico"
      onRefresh={reload}
    >
      <Abastecimento />
    </ScreenScroll>
  );
}
