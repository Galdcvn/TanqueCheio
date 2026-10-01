package expo.modules.tanquetracking

import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Funcoes geometricas puras (sem Android, sem I/O) para que possam ser
 * testadas na JVM via `./gradlew :tanque-tracking:test` sem precisar de aparelho.
 */
object GeoMath {
  private const val EARTH_RADIUS_M = 6_371_008.8

  /**
   * Distancia em metros entre dois pontos na Terra pela formula de Haversine.
   * Haversine e numericamente estavel para distancias curtas (o modelo de
   * "distancia em X/Y" perde precisao em pontos proximos).
   */
  fun haversineMeters(
    lat1: Double,
    lon1: Double,
    lat2: Double,
    lon2: Double
  ): Double {
    val dLat = Math.toRadians(lat2 - lat1)
    val dLon = Math.toRadians(lon2 - lon1)
    val a = sin(dLat / 2).pow(2) +
      cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2).pow(2)
    val c = 2 * asin(sqrt(a.coerceIn(0.0, 1.0)))
    return EARTH_RADIUS_M * c
  }

  fun haversineMeters(a: GeoPoint, b: GeoPoint): Double =
    haversineMeters(a.latitude, a.longitude, b.latitude, b.longitude)
}