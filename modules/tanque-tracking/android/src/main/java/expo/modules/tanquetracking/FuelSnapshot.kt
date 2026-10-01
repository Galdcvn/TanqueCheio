package expo.modules.tanquetracking

/**
 * Snapshot do estado de combustivel, escrito pelo JS (que roda o motor de
 * calculo completo em `src/fuel/engine.ts`) e lido pelo Kotlin.
 *
 * Por que nao recalcular o consumo em Kotlin? A calibracao depende de media
 * movel e regras de negocio que ja vivem em TypeScript com testes. Duplicar
 * isso em Kotlin seria duas implementacoes para divergirem. O preco desta
 * decisao e que o app precisa ter aberto pelo menos uma vez depois de voce
 * abastecer para o alerta de reserva conhecer o novo nivel — o que ja e o caso
 * na pratica, porque registrar um abastecimento exige o app aberto.
 */
data class FuelSnapshot(
  val referenceLiters: Double,
  val referenceOdometerMeters: Double,
  val consumptionKmPerLiter: Double,
  val reserveThresholdLiters: Double,
  val capacityLiters: Double
) {
  /**
   * Litros restantes no instante [odometerMeters].
   * Mesmas formulas do motor TS: litros_gastos = km / consumo.
   */
  fun litersRemaining(odometerMeters: Double): Double {
    if (consumptionKmPerLiter <= 0) return referenceLiters
    // Distancia negativa nao vira combustivel de graca. Acontece quando o
    // snapshot ainda esta com o odometro antigo (app aberto logo apos
    // abastecer, ou GPS parado enquanto o usuario andou de moto).
    val km = (odometerMeters - referenceOdometerMeters).coerceAtLeast(0.0) / 1000.0
    val used = km / consumptionKmPerLiter
    return (referenceLiters - used).coerceIn(0.0, capacityLiters)
  }

  companion object {
    const val KEY_REFERENCE_LITERS = "fuel.referenceLiters"
    const val KEY_REFERENCE_ODOMETER = "fuel.referenceOdometerMeters"
    const val KEY_CONSUMPTION = "fuel.consumptionKmPerLiter"
    const val KEY_RESERVE = "fuel.reserveThresholdLiters"
    const val KEY_CAPACITY = "fuel.capacityLiters"

    fun read(db: TankDbHelper): FuelSnapshot {
      fun num(key: String, fallback: Double): Double =
        db.getSetting(key)?.toDoubleOrNull() ?: fallback

      return FuelSnapshot(
        referenceLiters = num(KEY_REFERENCE_LITERS, 11.6),
        referenceOdometerMeters = num(KEY_REFERENCE_ODOMETER, 0.0),
        consumptionKmPerLiter = num(KEY_CONSUMPTION, 31.0),
        reserveThresholdLiters = num(KEY_RESERVE, 1.5),
        capacityLiters = num(KEY_CAPACITY, 11.6)
      )
    }
  }
}