import { ScreenScroll } from '../../components/ScreenScroll';
import History from '../../screens/History';

export default function HistoricoRoute() {
  return (
    <ScreenScroll
      title="Historico"
      subtitle="Abastecimentos, correcoes e distâncias manuais"
    >
      <History />
    </ScreenScroll>
  );
}
