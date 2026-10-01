import { useCallback, useState } from 'react';

import { ScreenScroll } from '../../components/ScreenScroll';
import { useFuel } from '../../fuel/FuelContext';
import Trips from '../../screens/Trips';

export default function TrechosRoute() {
  const { reload } = useFuel();
  // Token local: cada refresh recarrega a lista de trechos sem precisar que a
  // tela receba props de fora.
  const [token, setToken] = useState(0);
  const refresh = useCallback(async () => {
    setToken((n) => n + 1);
    await reload();
  }, [reload]);

  return (
    <ScreenScroll
      title="Trechos"
      subtitle="Cada viagem registrada pelo GPS"
      onRefresh={refresh}
    >
      <Trips reloadToken={token} />
    </ScreenScroll>
  );
}