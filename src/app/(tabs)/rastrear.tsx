import { ScreenScroll } from '../../components/ScreenScroll';
import TrackerScreen from '../../screens/TrackerScreen';

export default function RastrearRoute() {
  return (
    <ScreenScroll
      title="Rastrear"
      subtitle="Distancia medida pelo GPS, inclusive com o app fechado"
    >
      <TrackerScreen />
    </ScreenScroll>
  );
}
