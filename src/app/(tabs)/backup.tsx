import { ScreenScroll } from '../../components/ScreenScroll';
import Backup from '../../screens/Backup';

export default function BackupRoute() {
  return (
    <ScreenScroll
      title="Backup"
      subtitle="Exporte ou importe os dados do app"
    >
      <Backup />
    </ScreenScroll>
  );
}
