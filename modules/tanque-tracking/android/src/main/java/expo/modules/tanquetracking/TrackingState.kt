package expo.modules.tanquetracking

import java.util.UUID

/**
 * Estado do rastreamento compartilhado entre o modulo Expo (JS) e o
 * foreground service.
 *
 * Por que um objeto estatico e nao o proprio service? O modulo Expo e
 * recriado a cada Fast Refresh / reload do bundle e destruido quando o
 * processo JS morre. O service nao. Se o JS guardasse o estado, ele perderia
 * tudo assim que a tela recarregasse. Aqui os dois lados leem o mesmo lugar.
 *
 * Todos os campos sao @Volatile porque o service escreve numa thread do
 * LocationManager e o JS le da thread do runtime.
 */
object TrackingState {
  @Volatile var isRunning: Boolean = false

  @Volatile var tripId: String? = null

  @Volatile var vehicleId: String? = null

  @Volatile var startedAt: Long = 0L

  @Volatile var distanceMeters: Double = 0.0

  /**
   * Quanto de [distanceMeters] ja foi gravado no banco. O service so faz
   * flush a cada N pontos, entao o odometro tem de ser
   * `totalNoBanco - lastFlushedDistance + distanceMeters`.
   * Sem isso a parte ainda nao gravada seria contada duas vezes (ou o
   * odometro ficaria atrasado, dependendo de como se somasse).
   */
  @Volatile var lastFlushedDistance: Double = 0.0

  @Volatile var acceptedPoints: Int = 0

  @Volatile var rejectedPoints: Int = 0

  /** Metros que entraram por linha reta em buraco de sinal: estimativa. */
  @Volatile var estimatedMeters: Double = 0.0

  /** Quantos buracos de sinal (> 20s sem fix) aconteceram. */
  @Volatile var gapEvents: Int = 0

  /** Velocidade instantânea (m/s). -1 = sem leitura válida. */
  @Volatile var currentSpeedMps: Double = -1.0

  @Volatile var source: String = "none"

  @Volatile var lastError: String? = null

  fun beginTrip(vehicleId: String? = null): String {
    val id = UUID.randomUUID().toString()
    tripId = id
    this.vehicleId = vehicleId
    startedAt = System.currentTimeMillis()
    distanceMeters = 0.0
    lastFlushedDistance = 0.0
    acceptedPoints = 0
    rejectedPoints = 0
    estimatedMeters = 0.0
    gapEvents = 0
    currentSpeedMps = -1.0
    lastError = null
    isRunning = true
    return id
  }

  fun endTrip() {
    isRunning = false
    tripId = null
    vehicleId = null
    startedAt = 0L
    distanceMeters = 0.0
    lastFlushedDistance = 0.0
    acceptedPoints = 0
    rejectedPoints = 0
    estimatedMeters = 0.0
    gapEvents = 0
    currentSpeedMps = -1.0
    source = "none"
  }

  fun fail(message: String) {
    lastError = message
    endTrip()
  }

  /** Snapshot imutavel para enviar ao JS. */
  fun toMap(): Map<String, Any?> = mapOf(
    "isRunning" to isRunning,
    "tripId" to tripId,
    "vehicleId" to vehicleId,
    "startedAt" to if (isRunning) startedAt else null,
    "distanceMeters" to distanceMeters,
    "acceptedPoints" to acceptedPoints,
    "rejectedPoints" to rejectedPoints,
    "estimatedMeters" to estimatedMeters,
    "gapEvents" to gapEvents,
    "currentSpeedMps" to if (isRunning && currentSpeedMps >= 0) currentSpeedMps else null,
    "source" to source,
    "lastError" to lastError
  )
}