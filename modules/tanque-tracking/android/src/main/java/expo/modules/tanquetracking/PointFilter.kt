package expo.modules.tanquetracking

/** Ponto de localizacao normalizado, independente de Fused ou LocationManager. */
data class GeoPoint(
  val latitude: Double,
  val longitude: Double,
  /** Precisao em metros. Valores negativos significam "desconhecida". */
  val accuracyMeters: Double,
  /** Velocidade em m/s. Valores negativos significam "desconhecida". */
  val speedMps: Double,
  val bearingDegrees: Double,
  val timestampMillis: Long
)

/** Limiares do filtro. Ficam num objeto proprio para virem de `settings` no futuro. */
data class FilterThresholds(
  val maxAccuracyMeters: Double = 25.0,
  val minSpeedMps: Double = 1.0,
  val maxGapSeconds: Double = 60.0,
  val jumpBaseMeters: Double = 30.0,
  val jumpSpeedFactor: Double = 1.5,
  val jumpSlackMeters: Double = 25.0,
  val consecutiveJumpsToRecover: Int = 3
)

/**
 * Resultado do filtro para um ponto recebido.
 *
 * - [accepted] verdadeiro  => o ponto vira a nova ancora.
 * - [distanceMeters]      => quanto somar na distancia do trecho.
 * - [reason]              => string curta para log/diagnostico.
 */
data class FilterDecision(
  val accepted: Boolean,
  val distanceMeters: Double,
  val reason: String
)

/**
 * Filtro de ruido de GPS. Classe PURA: nao importa nada de Android, entao roda
 * em `src/test` na JVM. O servico apenas alimenta `offer()` e executa o que for
 * retornado.
 *
 * Estrategia:
 * 1. Descarta ponto com precisao ruim (ruido puro).
 * 2. Descarta ponto parado (motor ligado no sinal, sem movimento).
 * 3. Se passou mais de `maxGapSeconds` desde a ancora (tunel/sem sinal), aceita
 *    como NOVA ancora somando ZERO. Sem isso, um salto de 5 minutos viraria
 *    centenas de metros de distancia inventada.
 * 4. Descarta "saltos" fisicamente impossiveis entre pontos consecutivos.
 * 5. Se varios saltos seguidos acontecerem, presume que a ancora atual era
 *    ruim e a substitui (recuperacao).
 */
class PointFilter(private val t: FilterThresholds = FilterThresholds()) {

  private var anchor: GeoPoint? = null
  private var consecutiveJumps = 0
  private var smoothedSpeedMps = 0.0

  fun reset() {
    anchor = null
    consecutiveJumps = 0
    smoothedSpeedMps = 0.0
  }

  fun offer(p: GeoPoint): FilterDecision {
    val a = anchor

    if (a == null) {
      if (p.accuracyMeters >= 0 && p.accuracyMeters > t.maxAccuracyMeters) {
        return FilterDecision(false, 0.0, "accuracy")
      }
      anchor = p
      updateSmoothedSpeed(p)
      return FilterDecision(true, 0.0, "first-point")
    }

    if (p.accuracyMeters > t.maxAccuracyMeters) {
      return FilterDecision(false, 0.0, "accuracy")
    }

    val dtMillis = p.timestampMillis - a.timestampMillis
    if (dtMillis <= 0) {
      return FilterDecision(false, 0.0, "out-of-order")
    }
    val dtSeconds = dtMillis / 1000.0

    // Perda de sinal: aceita como nova ancora sem somar distancia do buraco.
    if (dtSeconds > t.maxGapSeconds) {
      anchor = p
      consecutiveJumps = 0
      updateSmoothedSpeed(p)
      return FilterDecision(true, 0.0, "gap-anchor")
    }

    if (p.speedMps >= 0 && p.speedMps < t.minSpeedMps) {
      // Parado: nao soma distancia, mas AVANCA o relogio da ancora mantendo a
      // posicao. Sem isso, 2 minutos parado no semaforo fariam o proximo ponto
      // cair na regra de "gap" e perder a distancia do trecho inteiro — o
      // usuario veria o hodometro parado mesmo Having percorrido centenas de
      // metros. A posicao fica para tras de proposito: e dela que medimos o
      // proximo trecho.
      anchor = a.copy(timestampMillis = p.timestampMillis, accuracyMeters = bestAccuracy(a, p))
      return FilterDecision(false, 0.0, "stationary")
    }

    val dist = GeoMath.haversineMeters(a, p)

    // Usa a maior velocidade disponivel (ancora, ponto atual, ou suave) para
    // estimar "quanto seria plausivel andar em dt segundos".
    val referenceSpeed = maxOf(
      positiveOrZero(a.speedMps),
      positiveOrZero(p.speedMps),
      smoothedSpeedMps
    )
    val maxAllowed =
      t.jumpBaseMeters + referenceSpeed * dtSeconds * t.jumpSpeedFactor + t.jumpSlackMeters

    if (dist > maxAllowed) {
      consecutiveJumps++
      if (consecutiveJumps >= t.consecutiveJumpsToRecover) {
        // A ancora provavelmente era ruim (tunel, multipath forte).
        anchor = p
        consecutiveJumps = 0
        updateSmoothedSpeed(p)
        return FilterDecision(true, 0.0, "recovered-anchor")
      }
      return FilterDecision(false, 0.0, "jump")
    }

    consecutiveJumps = 0
    anchor = p
    updateSmoothedSpeed(p)
    return FilterDecision(true, dist, "ok")
  }

  /** Menor precisão conhecida entre dois pontos; -1 se nenhuma for conhecida. */
  private fun bestAccuracy(a: GeoPoint, b: GeoPoint): Double {
    val values = listOf(a.accuracyMeters, b.accuracyMeters).filter { it >= 0 }
    return values.minOrNull() ?: -1.0
  }

  private fun updateSmoothedSpeed(p: GeoPoint) {
    val s = positiveOrZero(p.speedMps)
    smoothedSpeedMps = if (s > 0) s else smoothedSpeedMps * 0.9
  }

  private fun positiveOrZero(v: Double) = if (v > 0) v else 0.0
}