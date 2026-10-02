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
  /**
   * A partir de tanto tempo sem fix, o intervalo deixa de ser "passo a passo" e
   * vira "buraco de sinal". Antes valia 60s e o buraco era creditado como ZERO.
   * Medindo duas viagens reais isso custou 1,6 km e 1,3 km: um tunel de 3
   * minutos a 30 km/h virou 1,4 km de rua literalmente apagados do odometro.
   *baixado para 20s porque, com 20 a 60s sem ponto, a regra de salto era
   * mais permissiva que a do buraco — o resultado era o pior dos dois.
   */
  val maxGapSeconds: Double = 20.0,
  val jumpBaseMeters: Double = 30.0,
  val jumpSpeedFactor: Double = 1.5,
  val jumpSlackMeters: Double = 25.0,
  /**
   * Piso da velocidade usada para dimensionar a tolerancia de salto.
   *
   * Sem este piso, dois fixes sem `speed` (o `hasSpeed()` do Play Services e
   * intermitente) deixavam a tolerancia travada em 30 + 25 = 55 m, SEMPRE, nao
   * importando quantos segundos tinham passado. Na rua isso derrubou 62% dos
   * pontos da primeira viagem. 3 m/s (11 km/h) e o piso de "esta andando".
   */
  val jumpMinSpeedMps: Double = 3.0,
  /**
   * Velocidade maxima que a linha reta de um buraco pode implicar para ainda
   * ser creditada. 35 m/s = 126 km/h. Acima disso nao e deslocamento, e um fix
   * pulado para outro pradiao.
   */
  val gapMaxSpeedMps: Double = 35.0,
  val consecutiveJumpsToRecover: Int = 3
)

/**
 * Resultado do filtro para um ponto recebido.
 *
 * - [accepted] verdadeiro  => o ponto vira a nova ancora.
 * - [distanceMeters]      => quanto somar na distancia do trecho.
 * - [estimated]           => o valor veio de um buraco de sinal (linha reta), e
 *                            por isso e uma estimativa, nao uma medicao.
 * - [reason]              => string curta para log/diagnostico.
 */
data class FilterDecision(
  val accepted: Boolean,
  val distanceMeters: Double,
  val reason: String,
  val estimated: Boolean = false
)

/**
 * Filtro de ruido de GPS. Classe PURA: nao importa nada de Android, entao roda
 * em `src/test` na JVM. O servico apenas alimenta `offer()` e executa o que for
 * retornado.
 *
 * Estrategia:
 * 1. Descarta ponto com precisao ruim (ruido puro).
 * 2. Descarta ponto parado (motor ligado no sinal, sem movimento).
 * 3. Passou [FilterThresholds.maxGapSeconds] sem fix, trata como BURACO DE
 *    SINAL e credita a linha reta entre as duas pontas, desde que a velocidade
 *    implicita seja plausivel. Isso e seguro por construcao: a distancia reta e
 *    o MINIMO do caminho percorrido, entao creditar ela nunca inventa distancia
 *    — no maximo continua subestimando a curva. Antes credito zero.
 * 4. Descarta "saltos" fisicamente impossiveis entre pontos consecutivos.
 * 5. Se varios saltos seguidos acontecerem, presume que a ancora atual era
 *    ruim e a substitui (recuperacao).
 *
 * Os contadores [estimatedMeters], [droppedMeters] e [gapEvents] existem para
 * a tela mostrar o quanto da viagem foi medido e o quanto foi so estimacao.
 * Sem eles o erro era invisivel: a viagem "fechava" em 1,3 km e nao havia como
 * saber que 1,6 km tinham sido descartados.
 */
class PointFilter(private val t: FilterThresholds = FilterThresholds()) {

  private var anchor: GeoPoint? = null
  private var consecutiveJumps = 0
  private var smoothedSpeedMps = 0.0

  /** Metros creditados por linha reta em buraco de sinal: medido no escuro. */
  var estimatedMeters: Double = 0.0
    private set

  /** Metros de deslocamento que o filtro recusou creditar. */
  var droppedMeters: Double = 0.0
    private set

  /** Quantos buracos de sinal aconteceram nesta viagem. */
  var gapEvents: Int = 0
    private set

  fun reset() {
    anchor = null
    consecutiveJumps = 0
    smoothedSpeedMps = 0.0
    estimatedMeters = 0.0
    droppedMeters = 0.0
    gapEvents = 0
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

    // Buraco de sinal. Credita a linha reta em vez de zero, so quando a
    // velocidade implicita e plausivel.
    if (dtSeconds > t.maxGapSeconds) {
      gapEvents++
      val dist = GeoMath.haversineMeters(a, p)
      val impliedSpeed = dist / dtSeconds
      val credited = if (impliedSpeed <= t.gapMaxSpeedMps) dist else 0.0
      if (credited > 0.0) estimatedMeters += credited else droppedMeters += dist
      anchor = p
      consecutiveJumps = 0
      updateSmoothedSpeed(p)
      return FilterDecision(
        accepted = true,
        distanceMeters = credited,
        reason = if (credited > 0.0) "gap-credited" else "gap-too-fast",
        estimated = credited > 0.0
      )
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

    // Usa a maior velocidade disponivel (ancora, ponto atual, suave) para
    // estimar "quanto seria plausivel andar em dt segundos". O piso e
    // obrigatorio: sem ele, fix sem `speed` trava a tolerancia em 55 m.
    val referenceSpeed = maxOf(
      positiveOrZero(a.speedMps),
      positiveOrZero(p.speedMps),
      smoothedSpeedMps,
      t.jumpMinSpeedMps
    )
    val maxAllowed =
      t.jumpBaseMeters + referenceSpeed * dtSeconds * t.jumpSpeedFactor + t.jumpSlackMeters

    if (dist > maxAllowed) {
      consecutiveJumps++
      droppedMeters += dist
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