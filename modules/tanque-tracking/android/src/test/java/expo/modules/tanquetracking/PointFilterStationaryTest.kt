package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Cobre o comportamento que quebrou em campo: parado por mais de
 * `maxGapSeconds` (semaforo, posto, fila) e depois arrancando.
 */
class PointFilterStationaryTest {

  private val t0 = 1_700_000_000_000L

  /** 1 grau de latitude ≈ 111.320 m. */
  private fun northMeters(meters: Double): Double = meters / 111_320.0

  private fun point(
    lat: Double,
    speed: Double,
    secondsFromStart: Long,
    accuracy: Double = 5.0
  ) = GeoPoint(
    latitude = lat,
    longitude = 0.0,
    accuracyMeters = accuracy,
    speedMps = speed,
    bearingDegrees = 0.0,
    timestampMillis = t0 + secondsFromStart * 1000
  )

  @Test
  fun `parado por mais de 60s nao perde a distancia seguinte`() {
    val f = PointFilter()

    // Ancora inicial.
    f.offer(point(0.0, 0.0, 0))

    // 90 s parado no semaforo: pontos rejeitados, mas o relogio anda.
    repeat(9) { i ->
      val d = f.offer(point(0.0, 0.0, 10L * (i + 1)))
      assertFalse("ponto parado deve ser rejeitado", d.accepted)
      assertEquals(0.0, d.distanceMeters, 1e-9)
    }

    // Arrancou: 200 m em 10 s a 20 m/s. Se o relogio nao tivesse advancing,
    // isso cairia na regra de gap e devolveria distancia zero.
    val d = f.offer(point(northMeters(200.0), 20.0, 100))
    assertTrue("ponto em movimento deve ser aceito", d.accepted)
    assertEquals(200.0, d.distanceMeters, 2.0)
  }

  @Test
  fun `parado mantem a ancora mesmo com precisao pior`() {
    val f = PointFilter()
    // A ancora nasce com precisao boa.
    f.offer(point(0.0, 0.0, 0, accuracy = 3.0))
    // Parado chegando com precisao ruim: rejeitado por precisao, e a ancora
    // NAO muda — é a ancora boa que continua valendo.
    val ruim = f.offer(point(0.0, 0.0, 5, accuracy = 40.0))
    assertFalse("precisao ruim deve ser rejeitada mesmo parado", ruim.accepted)
    // Parado com precisao aceitavel: rejeitado por parado, ancora mantida.
    f.offer(point(0.0, 0.0, 10, accuracy = 4.0))

    // Agora um movimento pequeno e coerente: 2 s a 5 m/s = 10 m.
    val d = f.offer(point(northMeters(10.0), 5.0, 12))
    assertTrue(d.accepted)
    assertEquals(10.0, d.distanceMeters, 1.5)
  }

  @Test
  fun `velocidade desconhecida nao e tratada como parado`() {
    val f = PointFilter()
    f.offer(point(0.0, -1.0, 0))
    // speed = -1 significa "o provider nao informou"; nao pode ser lido como 0.
    val d = f.offer(point(northMeters(30.0), -1.0, 2))
    assertTrue(d.accepted)
    assertEquals(30.0, d.distanceMeters, 2.0)
  }
}
