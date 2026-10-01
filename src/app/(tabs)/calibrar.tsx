import { ScreenScroll } from '../../components/ScreenScroll';
import Calibrate from '../../screens/Calibrate';

export default function CalibrarRoute() {
  return (
    <ScreenScroll
      title="Calibrar consumo"
      subtitle="Tanque cheio e o unico evento que mede o consumo real"
    >
      <Calibrate />
    </ScreenScroll>
  );
}
