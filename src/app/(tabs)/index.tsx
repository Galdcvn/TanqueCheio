import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Dashboard from '../../screens/Dashboard';

export default function PainelRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="Tanque cheio"
      subtitle="Rastreador de distância e combustível do seu veículo"
      onRefresh={reload}
    >
      <Dashboard />
    </ScreenScroll>
  );
}