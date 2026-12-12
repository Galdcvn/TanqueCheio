# Plano de implementação — TanqueCheio

Plano estruturado por prioridade. Cada módulo é **entregável e buildável em APK** de forma independente (respeitando dependências indicadas).

> Contexto do produto: o valor central é usar o TanqueCheio **enquanto navega** (Maps/Waze), vendo consumo/velocidade na tela/overlay ao mesmo tempo. A navegação é delegada a apps de mapa (deep link); o TanqueCheio agrega rastreio, consumo, velocidade e overlay.

## Premissas (para todo módulo gerar APK)

- **Cada módulo é um incremento completo**: mergeável sozinho, sem feature “pela metade”; não depende de módulo de prioridade menor.
- **Gate de qualidade (obrigatório ao fechar o módulo):**
  - `npm run typecheck`
  - `npm run test`
  - `npm run lint` (sem novos erros; warnings preexistentes ok)
  - `npm run test:kotlin` **quando houver mudança em `modules/tanque-tracking/android`**
- **Build APK (obrigatório ao fechar o módulo):** gerar um APK instalável.
  - JS-only: `npm run build:apk:debug` (ou `cd android && ./gradlew :app:assembleDebug`).
  - Nativo / config plugin / `app.json` com impacto nativo: `npx expo prebuild --platform android` (CNG) e então build do APK; **exige rebuild/dev build** (Expo Go não cobre módulo nativo).
- **Compatibilidade:** não quebrar dados existentes. Mudança de schema = migração aditiva + vínculo dos registros antigos.
- **Fora de escopo (intencional):** navegação própria (voz/trânsito/reroute). O TanqueCheio não substitui Maps/Waze.

---

## M1 — P0 (maior valor): “Modo Dirigir” base (destino + 1 toque)

**Objetivo:** tornar intencional o uso “navegar no Maps/Waze + consumo/velocidade do TanqueCheio” (sem parecer improviso).

**Escopo (entregável):**
- Bloco **Modo Dirigir** na tela Rastrear (e atalho no Painel): campo **Destino** (texto/endereço) + seletor **Google Maps / Waze / Outro (mapa do sistema)**.
- **Partida implícita = localização atual** (sem campo).
- Ação **“Ir” (um toque)**, em sequência guiada:
  1. Pré-checagem (reuso de `src/permissions.ts`): localização (foreground+background), notificações (Android 13+), GPS/bateria; verificar overlay (`TanqueTracking.hasOverlayPermission()`).
  2. Se faltar permissão, oferecer o ajuste no próprio fluxo (abrir tela certa); só seguir quando ok.
  3. Iniciar rastreio se parado (`start()`).
  4. Ligar overlay se permitido/desligado (`startOverlay()`); se sem permissão, avisar mas seguir com a navegação (não bloquear).
  5. Abrir o app escolhido **já com rota traçada**.
- Ação avulsa **“Abrir só o mapa”** (não mexe em rastreio/overlay).
- Lembrar **último app escolhido** (persistência simples via `getSetting/setSetting`, sem mudança de schema).
- Copy/estado: “Modo dirigir ativo” (gravando + overlay + app).

**Deep links (sem API paga):**
- Google Maps: `https://www.google.com/maps/dir/?api=1&destination=<enc>&travelmode=driving` (sem `origin` = localização atual).
- Waze: `https://waze.com/ul?q=<enc>&navigate=yes`.
- Outro: `geo:0,0?q=<enc>` (handler do sistema) com fallback.

**Arquivos (previstos):** `src/screens/TrackerScreen.tsx`, `src/screens/Dashboard.tsx` (atalho), novo `src/navigation/routeLinks.ts` (builder puro/testável), `src/permissions.ts` (reuso), testes `src/navigation/routeLinks.test.ts`. Uso de `expo-linking` (já instalado).

**Nativo:** nenhum (JS-only).  
**Depende de:** nada.

**Critérios de aceite:**
- Destino válido abre o app correto com rota.
- “Ir” inicia rastreio + overlay (quando permitido) e abre navegação.
- Sem destino mostra erro claro.
- Fluxo não trava quando overlay não concedido.

**APK:** debug instalável; fluxo validado em aparelho Android.

---

## M2 — P0: Modo Dirigir completo (paradas + recentes/favoritos)

**Objetivo:** completar o fluxo de rota sem custo de API.

**Escopo (entregável):**
- Campo **Paradas** opcional (lista de textos; adicionar/remover/reordenar simples).
- Regra por app:
  - Google Maps: suporta `waypoints=` (rota completa com paradas).
  - Waze: **sem suporte público confiável a múltiplas paradas** via deep link → avisar e oferecer “abrir no Waze só com destino” ou “abrir no Google Maps com paradas”.
  - Outro: só destino (aviso se houver paradas).
- **Recentes/favoritos** locais (sem autocomplete/API): salvar destino/paradas ao navegar; listar recentes; marcar favorito (nome opcional); reutilizar com 1 toque. Limite de recentes (ex.: 10).
- Persistência em JSON via setting existente (`getSetting/setSetting`) — **sem migração de schema**.

**Arquivos:** `src/navigation/routeLinks.ts` (+ testes de waypoints/encoding/fallback), `src/screens/TrackerScreen.tsx` (UI de paradas/recentes), pequeno helper `src/navigation/routeHistory.ts`.

**Nativo:** nenhum.  
**Depende de:** M1.

**Critérios de aceite:**
- Maps abre com paradas; Waze faz fallback com aviso.
- Recentes/favoritos persistem entre sessões.
- “Ir” continua 1 toque.

**APK:** debug instalável.

---

## M3 — P1: Overlay “produto” (integração redonda)

**Objetivo:** o overlay deixar de parecer improviso sobre o mapa.

**Escopo (entregável):**
- UI compacta tipo card (velocidade + combustível + km do trecho + estado Gravando/Parado), hierarquia clara.
- Ação **iniciar/parar** no overlay.
- **Minimizar/expandir** (bolha com 1 métrica).
- **Lembrar posição** (x/y) entre sessões.
- Toque abre o TanqueCheio na tela de rastreio/painel.
- Manter comportamento atual (visível mesmo parado) e coerência com widget.

**Arquivos (nativo Android):** `modules/tanque-tracking/android/.../OverlayService.kt`, `modules/tanque-tracking/android/src/main/res/layout/overlay_fuel.xml`, ajustes em `TanqueTrackingModule.kt` / `modules/tanque-tracking/src/TanqueTrackingModule.ts` / `modules/tanque-tracking/src/TanqueTracking.types.ts` se expor estado/posições; `TrackingService.kt`/widget apenas se necessário para consistência.

**Nativo:** sim (Android).  
**Depende de:** nenhum (recomendado após M1/M2 pelo valor de fluxo).

**Critérios de aceite:**
- Overlay funcional sobre Maps/Waze.
- Posição persiste; minimizar/expandir ok.
- Toque abre o app; iniciar/parar reflete estado real.

**APK:** rebuild obrigatório (nativo); validar em aparelho real (overlay + bateria/OEM).

---

## M4 — P1: Onboarding + neutralização “moto” (democratização MVP)

**Objetivo:** suportar moto/carro/outro sem mudar o motor.

**Escopo (entregável):**
- **Primeiro acesso**: flag `onboardingCompleted` (setting). Usuário existente (já tem dados/settings) é marcado concluído automaticamente (sem incomodar).
- Modal/tela inicial: tipo **Moto / Carro / Outro** + campos editáveis pré-preenchidos (**consumo km/L, capacidade L, reserva L**).
  - Sugestões: Moto (31 km/L, 11,6 L, 1,5 L) / Carro (11 km/L, 50 L, 5 L) / Outro (genérico/editável).
- “Começar” salva nas settings; **o motor segue igual** (`src/fuel/engine.ts` não muda).
- Neutralizar copy “moto” → “veículo” na UI e em permissões (`app.json` `locationAlwaysAndWhenInUsePermission`, títulos/textos). **Não** renomear package/bundle/id neste módulo (decisão de publicação à parte).

**Arquivos:** `src/fuel/types.ts` (defaults/aux), `src/fuel/FuelContext.tsx`/`useFuel.ts` (flag), nova tela/modal de onboarding (ex. `src/screens/Onboarding.tsx`), `src/app/_layout.tsx`/rotas, `app.json`, textos em telas.

**Nativo:** só config (`app.json`) → requer prebuild/rebuild.  
**Depende de:** nada.

**Critérios de aceite:**
- App novo pede configuração inicial.
- App existente abre normal com dados intactos.
- Valores salvos alimentam painel/cálculo corretamente.

**APK:** debug instalável (rebuild por config).

---

## M5 — P2: Multi-veículo (base de dados + migração segura)

**Objetivo:** suportar vários veículos sem perder histórico (mudança estrutural).

**Escopo (entregável):**
- **Migração DB v6** (`TrackingStore.kt`, aditiva):
  - tabela `vehicles` (id, name/apelido, type, tank_capacity_liters, initial_km_per_liter, reserve_threshold_liters, consumption_override_km_per_liter, calibration_window, min_calibration_distance_km, odometer_initial_meters DEFAULT 0, is_default, updated_at, deleted_at, synced).
  - `vehicle_id` em `trips`, `refuels`, `tank_adjustments`, `manual_distances` (gps_points ficam ligados ao trip).
  - setting `activeVehicleId`.
  - Migração: criar veículo “Veículo 1” a partir das settings atuais, default+ativo, **vincular todos os registros existentes** a ele.
- **Odômetro por veículo** = `odometer_initial_meters` + soma(trips GPS) + soma(manual_distances) **filtrados por `vehicle_id`**.
- APIs nativas/TS para CRUD veículo + veículo ativo; funções existentes passam a operar sobre o **veículo ativo** (compatível).
- `useFuel`/tipos passam a carregar settings do veículo ativo; motor (`src/fuel/engine.ts`) segue o mesmo.

**Arquivos:** `modules/tanque-tracking/android/.../TrackingStore.kt`, `modules/tanque-tracking/android/.../TanqueTrackingModule.kt`, `modules/tanque-tracking/src/TanqueTrackingModule.ts`, `modules/tanque-tracking/src/TanqueTracking.types.ts`, `src/fuel/types.ts`, `src/fuel/useFuel.ts`, `src/fuel/FuelContext.tsx`.

**Nativo:** sim (schema/módulo).  
**Depende de:** M4 (valores iniciais/onboarding). Recomendado ter backup antes (M7 depois).

**Critérios de aceite:**
- Upgrade preserva 100% dos dados existentes.
- Odômetro/consumo/histórico batem com antes da migração.
- App funciona com 1 veículo padrão.

**APK:** rebuild obrigatório; testar upgrade sobre base com dados reais.

---

## M6 — P2: Multi-veículo (UI, seleção no rastreio, resumo)

**Objetivo:** expor multi-veículo de forma usável.

**Escopo (entregável):**
- Tela **Meus veículos**: criar/editar/arquivar (soft-delete; bloquear exclusão com histórico), apelido, tipo, padrão.
- **Selecionar veículo ao iniciar rastreio** (Rastrear + atalho Painel), padrão pré-selecionado; gravar `vehicle_id` no trip. Abastecimento/ajuste/distância manual vão no veículo ativo.
- Indicador de **veículo ativo** no Painel/topo (e overlay se viável).
- **Resumo por veículo**: km total, consumo médio, autonomia, total gasto (R$), R$/L médio, litros, nº trechos/abastecimentos (filtrado por `vehicle_id`).

**Arquivos:** telas (`src/app/*`, `src/screens/*` Dashboard/Tracker/History/Trips/Calibrate/ManualDistance), `src/fuel/useFuel.ts`/contexto, módulo para listar por veículo/resumo, overlay/widget (mostrar ativo) se incluído.

**Nativo:** possivelmente leve (overlay/widget).  
**Depende de:** M5.

**Critérios de aceite:**
- Trocar veículo isola odômetro/histórico/resumo.
- Rastreio salva no veículo escolhido; padrão funciona.
- Resumo por veículo confere com os dados.

**APK:** rebuild; validar fluxo completo.

---

## M7 — P3: Backup (exportar/importar)

**Objetivo:** segurança dos dados (especialmente antes/depois de migrações).

**Escopo (entregável):**
- **Exportar** JSON versionado (`schemaVersion`, `exportedAt`, vehicles, settings, refuels, tank_adjustments, manual_distances, trips; `gps_points` opcional por tamanho) e compartilhar/salvar.
- **Importar** com validação de versão/schema + confirmação (“substituir/restaurar”; avisar para exportar antes).
- UI em Configurações.

**Arquivos:** novo `src/backup/*` (serialize/validate), tela Configurações, módulo nativo para dump/restore transacional (ou via APIs existentes) — preferir caminho que preserve consistência.

**Dependências:** `expo-document-picker` / `expo-sharing` / `expo-file-system` (instalar com `npx expo install`), confirmar API na doc da SDK 54 no momento de implementar.  
**Depende de:** M5 (formato estável; pode ser antecipado com versionamento de schema, mas o ideal é após multi-veículo).

**Critérios de aceite:**
- Export → import restaura dados corretamente.
- Arquivo inválido é rejeitado.
- Nenhum dado corrompido.

**APK:** debug instalável.

---

## Resumo (prioridade / build)

| Módulo | Prioridade | Tipo | Rebuild nativo? | Valor entregue |
|---|---:|---|---|---|
| M1 Modo Dirigir base | P0 | JS | não | “Ir” = rastrear + overlay + abrir rota |
| M2 Paradas + recentes/favoritos | P0 | JS | não | Rota completa + memória local |
| M3 Overlay produto | P1 | Nativo Android | sim | Integração “de verdade” sobre o mapa |
| M4 Onboarding + neutralizar | P1 | JS + config | sim (config) | App para qualquer veículo |
| M5 Multi-veículo base+migração | P2 | Nativo+JS | sim | Dados separados com segurança |
| M6 Multi-veículo UI+resumo | P2 | JS (+leve nativo) | provável | Seleção/gestão/resumo por veículo |
| M7 Backup | P3 | JS (+deps) | conforme deps | Segurança/migração de dados |

**Ordem de execução recomendada:** M1 → M2 → M3 → M4 → M5 → M6 → M7.  
(Alternativa: M4 pode vir logo após M2 se a prioridade for democratizar antes de polir o overlay.)

## Notas técnicas

- Overlay/widget/rastreamento nativo = **Android**; mudanças em `modules/tanque-tracking/android` ou `android/` (CNG) exigem **rebuild/dev build** (Expo Go não cobre).
- `expo-linking` já está instalado (abrir Maps/Waze/geo). `expo-keep-awake` já está em uso durante rastreio.
- Waze: paradas múltiplas = limitação real do deep link (não do app) → tratar com fallback/aviso.
- O motor de consumo (`src/fuel/engine.ts`) permanece puro/genérico em todos os módulos.
- Renomear package/bundle (`com.tanquecheio.moto`) e nome comercial é decisão de publicação (impacta instalação/loja) — tratar separado da neutralização de UI.
