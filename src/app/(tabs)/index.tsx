import { useCallback, useState } from 'react';

import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Dashboard from '../../screens/Dashboard';

export default function PainelRoute() {
  const { reload } = useFuel();

  return (
    <ScreenScroll
      title="TanqueCheio Moto"
      subtitle="Rastreador de distância e combustível"
      onRefresh={reload}
    >
      <Dashboard />
    </ScreenScroll>
  );
}