import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import TanqueTracking from '../../modules/tanque-tracking';
import { effectiveOdometer, estimate, initialState, replay, suggestCapacity } from './engine';
import type { Dashboard, ManualDistance, Refuel, Settings, TankAdjustment, Vehicle } from './types';
import { DEFAULT_SETTINGS } from './types';

const SETTING_KEYS = {
  tankCapacityLiters: 'tankCapacityLiters',
  initialKmPerLiter: 'initialKmPerLiter',
  consumptionOverrideKmPerLiter: 'consumptionOverrideKmPerLiter',
  reserveThresholdLiters: 'reserveThresholdLiters',
  calibrationWindow: 'calibrationWindow',
  minCalibrationDistanceKm: 'minCalibrationDistanceKm',
} as const;

const ONBOARDING_KEY = 'onboardingCompleted';

type NullableSettingKey = 'consumptionOverrideKmPerLiter';

export type CapacitySuggestion = {
  suggestedLiters: number;
  reason: string;
};

async function loadSettings(): Promise<Settings> {
  const keys = Object.keys(SETTING_KEYS) as (keyof Settings)[];
  const values = await Promise.all(
    keys.map(async (key) => {
      const raw = await TanqueTracking.getSetting(SETTING_KEYS[key]);
      // Vazio = chave apagada. Para o override isso significa "sem override",
      // que e diferente de "zero" (zero seria um valor invalido).
      if (raw == null || raw.trim() === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    })
  );

  const out: Settings = { ...DEFAULT_SETTINGS };
  keys.forEach((key, i) => {
    const v = values[i];
    if (v == null) return;
    if (isNullable(key)) {
      (out as Record<NullableSettingKey, number | null>)[key] = v;
    } else {
      (out as Record<string, number>)[key] = v;
    }
  });
  return out;
}

function isNullable(key: keyof Settings): key is NullableSettingKey {
  return key === 'consumptionOverrideKmPerLiter';
}

/**
 * Mensagem legivel de um erro vindo da ponte nativa.
 *
 * O Android anexa o nome da classe e o codigo SQLite ("SQLiteException:
 * Queries can be performed using SQLiteDatabase query or rawQuery methods
 * only"), que e ruido para quem so quer saber que algo falhou.
 */
function describe(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const first = raw.split('\n')[0].trim();
  return first.length > 140 ? `${first.slice(0, 140)}...` : first;
}

export function useFuel() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [refuels, setRefuels] = useState<Refuel[]>([]);
  const [adjustments, setAdjustments] = useState<TankAdjustment[]>([]);
  const [manualDistances, setManualDistances] = useState<ManualDistance[]>([]);
  const [gpsOdometerMeters, setGpsOdometerMeters] = useState(0);
  const [manualTotalMeters, setManualTotalMeters] = useState(0);
  const [suggestion, setSuggestion] = useState<CapacitySuggestion | null>(null);
  const [notice, setNoticeText] = useState<string | null>(null);
  const [noticeId, setNoticeId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(true);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [activeVehicle, setActiveVehicleState] = useState<Vehicle | null>(null);
  /**
   * `noticeId` existe para o toast poder repetir uma mensagem identica. Como o
   * texto sozinho nao muda quando a pessoa repete a mesma acao (dois toques em
   * "Salvar" com valor invalido), um efeito dependente so do texto nao
   * dispararia a segunda vez.
   */
  const setNotice = useCallback((text: string) => {
    setNoticeText(text);
    setNoticeId((n) => n + 1);
  }, []);
  // Precisa ser ref e nao estado: escrever no estado durante o render causaria
  // um laco (setState -> render -> effect -> setState).
  const lastSnapshot = useRef<string>('');

  const reload = useCallback(async () => {
    try {
      const [r, a, md, stats, s, onboardingRaw, vehiclesList, active] = await Promise.all([
        TanqueTracking.listRefuels(200),
        TanqueTracking.listAdjustments(200),
        TanqueTracking.listManualDistances(500),
        TanqueTracking.getStats(),
        loadSettings(),
        TanqueTracking.getSetting(ONBOARDING_KEY),
        TanqueTracking.listVehicles().catch(() => []),
        TanqueTracking.getActiveVehicle().catch(() => null),
      ]);
      setRefuels(r);
      setAdjustments(a);
      setManualDistances(md);
      setGpsOdometerMeters(stats.gpsDistanceMeters);
      setManualTotalMeters(stats.manualDistanceMeters);
      setSettings(s);
      setVehicles((vehiclesList as Vehicle[]) ?? []);
      setActiveVehicleState((active as Vehicle | null) ?? null);

      // Migração suave: usuário existente (já tem dados/config alterada) não vê onboarding.
      const hasAnyData = r.length > 0 || a.length > 0 || md.length > 0 || (stats.totalDistanceMeters ?? 0) > 0;
      const hasCustomSettings =
        s.tankCapacityLiters !== DEFAULT_SETTINGS.tankCapacityLiters ||
        s.initialKmPerLiter !== DEFAULT_SETTINGS.initialKmPerLiter ||
        s.reserveThresholdLiters !== DEFAULT_SETTINGS.reserveThresholdLiters ||
        s.consumptionOverrideKmPerLiter != null;
      const completed = onboardingRaw === 'true' || (onboardingRaw == null && (hasAnyData || hasCustomSettings));
      if (onboardingRaw == null && completed) {
        void TanqueTracking.setSetting(ONBOARDING_KEY, 'true').catch(() => {});
      }
      setOnboardingCompleted(completed);
    } catch (err) {
      // `Promise.all` rejeita no primeiro erro, entao uma unica chamada que
      // falha deixaria `loading` preso em true e o painel inteiro sem dado.
      // Tambem nao queremos "Uncaught (in promise)" no console: o chamador
      // descarta a promise com `void reload()`.
      setLoading(false);
      setNotice(`Não consegui ler os dados: ${describe(err)}`);
      return;
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
    // O odometro cresce enquanto o rastreamento roda, entao releemos o total.
    // Só com o rastreamento ativo: com o app parado o número não muda, e acordar
    // o runtime a cada 5s para ler o mesmo valor gasta bateria sem ganho.
    let id: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (id != null) return;
      id = setInterval(() => {
        void TanqueTracking.getStats().then((stats) =>
          setGpsOdometerMeters(stats.gpsDistanceMeters)
        );
      }, 5000);
    };
    const stopPolling = () => {
      if (id == null) return;
      clearInterval(id);
      id = null;
    };

    const unsub = TanqueTracking.addListener('onStatusChange', (s) => {
      if (s.isRunning) startPolling();
      else stopPolling();
    });
    if (TanqueTracking.isRunning()) startPolling();

    return () => {
      unsub.remove();
      stopPolling();
    };
  }, [reload]);

  /**
   * O estado vem sempre de `replay` do historico, e nao de um estado
   * acumulado. E o que faz editar/excluir um registro recalcular o painel
   * inteiro sem codigo extra (criterio de aceite da Fase 3).
   */
  const state = useMemo(() => {
    const events = [
      ...refuels.map((data) => ({ kind: 'refuel' as const, data })),
      ...adjustments.map((data) => ({ kind: 'adjustment' as const, data })),
    ];
    if (events.length === 0) return initialState(settings);
    return replay(events, settings, 0);
  }, [refuels, adjustments, settings]);

  /**
   * Odômetro efetivo: GPS + entradas manuais. É o número que o motor usa e o
   * mesmo que o Kotlin lê no alerta de reserva, então os dois lados concordam.
   */
  const odometerMeters = useMemo(
    () =>
      Math.max(0, activeVehicle?.odometerInitialMeters ?? 0) +
      effectiveOdometer(gpsOdometerMeters, manualDistances),
    [activeVehicle?.odometerInitialMeters, gpsOdometerMeters, manualDistances]
  );

  const capacityWarning = useMemo(() => {
    const latestFull = refuels.find((r) => r.isFull);
    if (!latestFull) return null;
    if (latestFull.liters > settings.tankCapacityLiters) {
      return `Você colocou ${latestFull.liters
        .toFixed(1)
        .replace('.', ',')} L num "tanque cheio", mas a capacidade configurada e ${settings.tankCapacityLiters
        .toFixed(1)
        .replace('.', ',')} L.`;
    }
    return null;
  }, [refuels, settings.tankCapacityLiters]);

  const dashboard: Dashboard = useMemo(
    () => estimate(state, odometerMeters, settings, capacityWarning),
    [state, odometerMeters, settings, capacityWarning]
  );

  /**
   * Publica o snapshot derivado para o Kotlin.
   *
   * O alerta de reserva (RF6) roda no foreground service e precisa funcionar
   * com o app fechado. Em vez de reimplementar a calibracao em Kotlin — duas
   * implementacoes que divergem — o JS escreve o resultado do motor e o Kotlin
   * so le e calcula "restante = referencia - (km percorridos / km/l)".
   */
  useEffect(() => {
    if (loading) return;
    const payload = [
      state.reference.litersAtPoint.toFixed(4),
      state.reference.odometerMeters.toFixed(1),
      state.consumptionKmPerLiter.toFixed(4),
      settings.reserveThresholdLiters.toFixed(4),
      settings.tankCapacityLiters.toFixed(4),
    ].join('|');
    if (payload === lastSnapshot.current) return;
    lastSnapshot.current = payload;

    void Promise.all([
      TanqueTracking.setSetting('fuel.referenceLiters', String(state.reference.litersAtPoint)),
      TanqueTracking.setSetting(
        'fuel.referenceOdometerMeters',
        String(state.reference.odometerMeters)
      ),
      TanqueTracking.setSetting(
        'fuel.consumptionKmPerLiter',
        String(state.consumptionKmPerLiter)
      ),
      TanqueTracking.setSetting(
        'fuel.reserveThresholdLiters',
        String(settings.reserveThresholdLiters)
      ),
      TanqueTracking.setSetting('fuel.capacityLiters', String(settings.tankCapacityLiters)),
    ]).catch(() => {
      // Falha aqui so significa que o alerta de reserva fica com o ultimo
      // valor conhecido; nao vale interromper o app.
      lastSnapshot.current = '';
    });
  }, [dashboard, loading, settings, state]);

  const updateRefuel = useCallback(
    async (id: string, liters: number, isFull: boolean, totalCost?: number | null) => {
      if (!(liters > 0)) {
        setNotice('Informe um valor maior que zero.');
        return;
      }
      if (totalCost != null && (!Number.isFinite(totalCost) || totalCost < 0)) {
        setNotice('Valor pago inválido.');
        return;
      }
      const current = refuels.find((r) => r.id === id);
      const cost = totalCost == null ? null : totalCost;
      await TanqueTracking.updateRefuel(
        id,
        liters,
        isFull,
        current?.odometerMeters ?? 0,
        cost
      );
      setNotice('Abastecimento atualizado.');
      await reload();
    },
    [refuels, reload]
  );

  const removeRecord = useCallback(
    async (table: 'refuels' | 'tank_adjustments' | 'manual_distances', id: string) => {
      await TanqueTracking.softDelete(table, id);
      setNotice('Registro excluído.');
      await reload();
    },
    [reload]
  );

  const addRefuel = useCallback(
    async (liters: number, isFull: boolean, totalCost?: number | null) => {
      if (!(liters > 0)) {
        setNotice('Informe um valor maior que zero.');
        return;
      }
      if (totalCost != null && (!Number.isFinite(totalCost) || totalCost < 0)) {
        setNotice('Valor pago inválido.');
        return;
      }

      const cost = totalCost == null ? null : totalCost;

      if (isFull && liters > settings.tankCapacityLiters) {
        setNotice(
          `${liters
            .toFixed(1)
            .replace('.', ',')} L excede a capacidade de ${settings.tankCapacityLiters
            .toFixed(1)
            .replace('.', ',')} L. Verifique o valor ou ajuste a capacidade em Configurações.`
        );
      } else {
        setNotice(
          isFull
            ? 'Abastecimento registrado (tanque cheio).'
            : 'Abastecimento parcial registrado.'
        );
      }

      const before = state;
      const created = await TanqueTracking.addRefuel(liters, isFull, odometerMeters, cost);
      const refuel: Refuel = { ...created, liters, isFull, odometerMeters, totalCost: cost };

      if (isFull) {
        setSuggestion(suggestCapacity(before, refuel, settings));
      }
      await reload();
    },
    [odometerMeters, reload, settings, state]
  );

  /**
   * Distância informada à mão. É o fallback para GPS quebrado: o usuário diz
   * quanto rodou e o motor aplica o rendimento vigente, sem o usuário precisar
   * saber km/l nem tocar em consumo.
   */
  const addManualDistance = useCallback(
    async (kilometers: number) => {
      if (!Number.isFinite(kilometers) || kilometers <= 0) {
        setNotice('Informe quantos km você rodou.');
        return;
      }

      // Gravamos o odômetro ANTERIOR: a nova distância entra somada a ele, e é
      // essa soma que vira o odômetro efetivo.
      const before = odometerMeters;
      const meters = kilometers * 1000;
      await TanqueTracking.addManualDistance(meters, before);

      const consumo = state.consumptionKmPerLiter;
      const gasto = consumo > 0 ? kilometers / consumo : 0;
      setNotice(
        `${String(kilometers.toFixed(1)).replace('.', ',')} km somados. ` +
          `Gasto estimado: ${gasto.toFixed(1).replace('.', ',')} L a ${String(consumo.toFixed(1)).replace('.', ',')} km/l.`
      );
      await reload();
    },
    [odometerMeters, reload, state.consumptionKmPerLiter]
  );

  const updateManualDistance = useCallback(
    async (id: string, kilometers: number) => {
      if (!Number.isFinite(kilometers) || kilometers < 0) {
        setNotice('Informe um valor válido.');
        return;
      }
      const current = manualDistances.find((d) => d.id === id);
      // Ao editar, a soma muda. O odômetro guardado é apenas informativo, mas
      // mantemos o valor consistente com o que o usuário viu.
      const odometer = Math.max(0, (current?.odometerMeters ?? 0));
      await TanqueTracking.updateManualDistance(id, kilometers * 1000, odometer);
      setNotice('Distância manual atualizada.');
      await reload();
    },
    [manualDistances, reload]
  );

  const addAdjustment = useCallback(
    async (litersSet: number) => {
      if (!Number.isFinite(litersSet) || litersSet < 0) {
        setNotice('Informe um nível válido.');
        return;
      }
      await TanqueTracking.addAdjustment(litersSet, odometerMeters);
      setNotice(`Nível corrigido para ${litersSet.toFixed(1).replace('.', ',')} L.`);
      await reload();
    },
    [odometerMeters, reload]
  );

  const saveSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await Promise.all(
        (Object.keys(SETTING_KEYS) as (keyof Settings)[]).map((key) => {
          const v = next[key];
          // Guardamos vazio em vez de "null": o valor gravado precisa continuar
          // sendo uma string, e vazio ja significa "sem override" na leitura.
          if (isNullable(key)) {
            return TanqueTracking.setSetting(
              SETTING_KEYS[key],
              v == null || !Number.isFinite(v) || v <= 0 ? '' : String(v)
            );
          }
          return TanqueTracking.setSetting(SETTING_KEYS[key], String(v));
        })
      );
      // O veiculo ativo guarda os mesmos numeros: manter os dois em sync evita
      // que a troca de veiculo sobrescreva um ajuste feito na tela de calibracao.
      if (activeVehicle?.id) {
        await TanqueTracking.updateVehicle({
          id: activeVehicle.id,
          name: activeVehicle.name,
          type: String(activeVehicle.type || 'moto'),
          tankCapacityLiters: next.tankCapacityLiters,
          initialKmPerLiter: next.initialKmPerLiter,
          reserveThresholdLiters: next.reserveThresholdLiters,
          consumptionOverrideKmPerLiter: next.consumptionOverrideKmPerLiter,
          calibrationWindow: next.calibrationWindow,
          minCalibrationDistanceKm: next.minCalibrationDistanceKm,
          odometerInitialMeters: activeVehicle.odometerInitialMeters ?? 0,
          isDefault: !!activeVehicle.isDefault,
        }).catch(() => null);
      }
      setNotice('Configurações salvas.');
      await reload();
    },
    [activeVehicle, reload, settings]
  );

  /**
   * Liga/desliga o consumo travado. Desligar devolve o controle ao motor: media
   * dos trechos calibrados, ou o valor inicial se ainda nao houve calibracao.
   */
  const setConsumptionOverride = useCallback(
    async (kmPerLiter: number | null) => {
      const value =
        kmPerLiter != null && Number.isFinite(kmPerLiter) && kmPerLiter > 0
          ? kmPerLiter
          : null;
      await saveSettings({ consumptionOverrideKmPerLiter: value });
      setNotice(
        value == null
          ? 'Consumo volta a ser o medido pelo app.'
          : `Consumo travado em ${value.toFixed(1).replace('.', ',')} km/l.`
      );
    },
    [saveSettings]
  );

  const acceptSuggestion = useCallback(async () => {
    if (!suggestion) return;
    await saveSettings({ tankCapacityLiters: suggestion.suggestedLiters });
    setSuggestion(null);
  }, [saveSettings, suggestion]);

  const dismissSuggestion = useCallback(() => setSuggestion(null), []);

  const completeOnboarding = useCallback(
    async (patch: Partial<Settings>) => {
      await saveSettings(patch);
      await TanqueTracking.setSetting(ONBOARDING_KEY, 'true').catch(() => {});
      setOnboardingCompleted(true);
      setNotice('Configuração inicial salva. Bom uso!');
    },
    [saveSettings, setNotice]
  );

  const setActiveVehicle = useCallback(
    async (vehicleId: string) => {
      await TanqueTracking.setActiveVehicle(vehicleId);
      const active = (await TanqueTracking.getActiveVehicle().catch(() => null)) as Vehicle | null;
      if (active) {
        const patch: Partial<Settings> = {
          tankCapacityLiters: active.tankCapacityLiters,
          initialKmPerLiter: active.initialKmPerLiter,
          reserveThresholdLiters: active.reserveThresholdLiters,
          consumptionOverrideKmPerLiter: active.consumptionOverrideKmPerLiter ?? null,
          calibrationWindow: active.calibrationWindow,
          minCalibrationDistanceKm: active.minCalibrationDistanceKm,
        };
        await Promise.all(
          (Object.keys(SETTING_KEYS) as (keyof Settings)[]).map((key) => {
            const v = patch[key];
            if (isNullable(key)) {
              return TanqueTracking.setSetting(
                SETTING_KEYS[key],
                v == null || !Number.isFinite(v) || v <= 0 ? '' : String(v)
              );
            }
            return TanqueTracking.setSetting(SETTING_KEYS[key], String(v));
          })
        );
      }
      await reload();
    },
    [reload]
  );

  const createVehicle = useCallback(
    async (input: Omit<Vehicle, 'id'>) => {
      const row = await TanqueTracking.createVehicle({
        name: input.name,
        type: String(input.type || 'moto'),
        tankCapacityLiters: input.tankCapacityLiters,
        initialKmPerLiter: input.initialKmPerLiter,
        reserveThresholdLiters: input.reserveThresholdLiters,
        consumptionOverrideKmPerLiter: input.consumptionOverrideKmPerLiter ?? null,
        calibrationWindow: input.calibrationWindow,
        minCalibrationDistanceKm: input.minCalibrationDistanceKm,
        odometerInitialMeters: input.odometerInitialMeters ?? 0,
        isDefault: !!input.isDefault,
      });
      await reload();
      return row as unknown as Vehicle;
    },
    [reload]
  );

  const updateVehicle = useCallback(
    async (vehicle: Vehicle) => {
      const row = await TanqueTracking.updateVehicle({
        id: vehicle.id,
        name: vehicle.name,
        type: String(vehicle.type || 'moto'),
        tankCapacityLiters: vehicle.tankCapacityLiters,
        initialKmPerLiter: vehicle.initialKmPerLiter,
        reserveThresholdLiters: vehicle.reserveThresholdLiters,
        consumptionOverrideKmPerLiter: vehicle.consumptionOverrideKmPerLiter ?? null,
        calibrationWindow: vehicle.calibrationWindow,
        minCalibrationDistanceKm: vehicle.minCalibrationDistanceKm,
        odometerInitialMeters: vehicle.odometerInitialMeters ?? 0,
        isDefault: !!vehicle.isDefault,
      });
      if (activeVehicle?.id === vehicle.id) {
        const patch: Partial<Settings> = {
          tankCapacityLiters: vehicle.tankCapacityLiters,
          initialKmPerLiter: vehicle.initialKmPerLiter,
          reserveThresholdLiters: vehicle.reserveThresholdLiters,
          consumptionOverrideKmPerLiter: vehicle.consumptionOverrideKmPerLiter ?? null,
          calibrationWindow: vehicle.calibrationWindow,
          minCalibrationDistanceKm: vehicle.minCalibrationDistanceKm,
        };
        await Promise.all(
          (Object.keys(SETTING_KEYS) as (keyof Settings)[]).map((key) => {
            const v = patch[key];
            if (isNullable(key)) {
              return TanqueTracking.setSetting(
                SETTING_KEYS[key],
                v == null || !Number.isFinite(v) || v <= 0 ? '' : String(v)
              );
            }
            return TanqueTracking.setSetting(SETTING_KEYS[key], String(v));
          })
        );
      }
      await reload();
      return row as unknown as Vehicle;
    },
    [activeVehicle?.id, reload]
  );

  const removeVehicle = useCallback(
    async (id: string) => {
      await TanqueTracking.deleteVehicle(id);
      await reload();
    },
    [reload]
  );

  // --- Resumo por veículo (filtrado por activeVehicle) ---
  const vehicleSummary = useMemo(() => {
    if (!activeVehicle) return null;
    const vid = activeVehicle.id;

    // Refuels do veículo — filtramos pelo vehicleId do registro, ou caímos de volta
    // para o veículo ativo quando o dado vier sem vehicleId (migração antiga).
    const vehicleRefuels = (refuels as Refuel[]).filter((r) => {
      const rvid = r.vehicleId ?? null;
      return rvid === vid || (rvid == null && activeVehicle?.id === vid);
    });

    const totalLiters = vehicleRefuels.reduce((sum, r) => sum + (r.liters ?? 0), 0);
    const totalCost = vehicleRefuels.reduce((sum, r) => sum + (r.totalCost ?? 0), 0);
    const totalCostValid = vehicleRefuels.filter((r) => r.totalCost != null && r.totalCost > 0);
    const avgPricePerLiter = totalCostValid.length > 0
      ? totalCostValid.reduce((sum, r) => sum + (r.totalCost ?? 0), 0) / totalCostValid.length
      : 0;

    // Trips do veículo (usando o odômetro efetivo do trip)
    const vehicleTrips = [] as any[]; // trips virão do stats/listTrips com vehicle_id

    const totalKm = Number((odometerMeters / 1000).toFixed(3));
    const consumptionKmPerLiter = totalLiters > 0 ? totalKm / totalLiters : 0;
    const autonomyKm = totalLiters > 0 ? ((dashboard?.litersRemaining ?? 0) * consumptionKmPerLiter) : 0;

    return {
      vehicleId: vid,
      vehicleName: activeVehicle.name,
      totalKm,
      totalLiters: Number(totalLiters.toFixed(3)),
      consumptionKmPerLiter: Number(consumptionKmPerLiter.toFixed(2)),
      autonomyKm: Number(autonomyKm.toFixed(1)),
      totalCost: Number(totalCost.toFixed(2)),
      avgPricePerLiter: Number(avgPricePerLiter.toFixed(2)),
      refuelsCount: vehicleRefuels.length,
    };
  }, [activeVehicle, refuels, odometerMeters, dashboard?.litersRemaining, settings]);

  const vehicleSummaryNull = useMemo(() => ({
    vehicleId: '',
    vehicleName: '-',
    totalKm: 0,
    totalLiters: 0,
    consumptionKmPerLiter: 0,
    autonomyKm: 0,
    totalCost: 0,
    avgPricePerLiter: 0,
    refuelsCount: 0,
  }), [activeVehicle]);

  // Função helper: soma de litros de refuels filtrando por veículo
  const sumRefuelsLiters = (vehicleId: string | null): number => {
    const list = (refuels as any[]).filter((r) => r.vehicleId === vehicleId || (r.vehicleId == null && !vehicleId));
    return list.reduce((sum, r) => sum + (r.liters ?? 0), 0);
  };

  // Função helper: contagem de refuels do veículo
  const countRefuels = (vehicleId: string | null): number => {
    const list = (refuels as any[]).filter((r) => r.vehicleId === vehicleId || (r.vehicleId == null && !vehicleId));
    return list.length;
  };

  // Função helper: soma de custo total dos refuels do veículo
  const sumRefuelsCost = (vehicleId: string | null): number => {
    const list = (refuels as any[]).filter((r) => r.vehicleId === vehicleId || (r.vehicleId == null && !vehicleId));
    return list.reduce((sum, r) => sum + (r.totalCost ?? 0), 0);
  };

  return {
    loading,
    onboardingCompleted,
    settings,
    refuels,
    adjustments,
    manualDistances,
    odometerMeters,
    gpsOdometerMeters,
    manualTotalMeters,
    state,
    dashboard,
    suggestion,
    notice,
    noticeId,
    vehicles,
    activeVehicle,
    vehicleSummary,
    setNotice,
    addRefuel,
    addAdjustment,
    updateRefuel,
    addManualDistance,
    updateManualDistance,
    removeRecord,
    saveSettings,
    setConsumptionOverride,
    acceptSuggestion,
    dismissSuggestion,
    completeOnboarding,
    setActiveVehicle,
    createVehicle,
    updateVehicle,
    removeVehicle,
    reload,
  };
}