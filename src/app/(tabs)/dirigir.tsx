import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Dirigir from '../../screens/Dirigir';

export default function DirigirRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="Dirigir"
      subtitle="Navegação, rotas recentes e histórico de trechos"
      onRefresh={reload}
    >
      <Dirigir />
    </ScreenScroll>
  );
}
