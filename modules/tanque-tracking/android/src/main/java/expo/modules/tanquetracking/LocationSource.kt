package expo.modules.tanquetracking

/** Eventos que as fontes de localizacao emitem para o service. */
sealed interface LocationEvent {
  /** Ponto aprovado pelo filtro. [distanceMeters] e o incremento a somar. */
  data class Accepted(
    val point: GeoPoint,
    val distanceMeters: Double,
    val reason: String,
    /** [distanceMeters] veio de buraco de sinal: e estimativa, nao medicao. */
    val estimated: Boolean = false
  ) : LocationEvent

  /** Ponto descartado pelo filtro (ruido). [reason] explica o motivo. */
  data class Rejected(
    val point: GeoPoint,
    val reason: String
  ) : LocationEvent

  /** Erro operacional (sem permissao, provider desligado, etc). */
  data class Error(val message: String) : LocationEvent
}

/** Contrato comum a Fused e LocationManager. */
interface LocationSource {
  fun start()
  fun stop()

  /** Metros ja creditados por linha reta em buraco de sinal. */
  val estimatedMeters: Double

  /** Quantos buracos de sinal (> 20s sem fix) ja aconteceram. */
  val gapEvents: Int
}