import { ScreenScroll } from '../../components/ScreenScroll';
import Configuracoes from '../../screens/Configuracoes';

export default function ConfiguracoesRoute() {
  return (
    <ScreenScroll title="Configurações" subtitle="Permissões do aparelho e calibragens">
      <Configuracoes />
    </ScreenScroll>
  );
}
