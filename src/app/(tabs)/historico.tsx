import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import History from '../../screens/History';

export default function HistoricoRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="Histórico"
      subtitle="Abastecimentos, correções e distâncias manuais"
      onRefresh={reload}
    >
      <History />
    </ScreenScroll>
  );
}
