package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Metros por grau de latitude (aproximado). */
private const val M_PER_DEG_LAT = 110_574.0

// `metersNorth` e `Number` para os testes poderem escrever `pt(0, 0)` e
// `pt(45, 3_000)` sem espalhar `.toDouble()`: Kotlin nao converte Int para
// Double implicitamente, mas converte Number.
private fun pt(
  metersNorth: Number,
  t: Long,
  speed: Double = -1.0,
  accuracy: Double = 5.0
) = GeoPoint(
  latitude = -23.5505 + metersNorth.toDouble() / M_PER_DEG_LAT,
  longitude = -46.6333,
  accuracyMeters = accuracy,
  speedMps = speed,
  bearingDegrees = 0.0,
  timestampMillis = t
)

class PointFilterTest {

  @Test
  fun `primeiro ponto vira ancora e nao soma distancia`() {
    val f = PointFilter()
    val d = f.offer(pt(0, 0, speed = 0.0))
    assertTrue(d.accepted)
    assertEquals("first-point", d.reason)
    assertEquals(0.0, d.distanceMeters, 0.0001)
  }

  @Test
  fun `primeiro ponto com precisao ruim e descartado`() {
    val f = PointFilter()
    val d = f.offer(pt(0, 0, accuracy = 50.0))
    assertFalse(d.accepted)
    assertEquals("accuracy", d.reason)
  }

  @Test
  fun `ponto parado e descartado`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 0.0)) // ancora
    val d = f.offer(pt(1, 3_000, speed = 0.5)) // 1 m, devagar demais
    assertFalse(d.accepted)
    assertEquals("stationary", d.reason)
  }

  @Test
  fun `movimento normal soma a distancia haversine`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 15.0))
    val d = f.offer(pt(45, 3_000, speed = 15.0)) // 45 m em 3 s
    assertTrue(d.reason, d.accepted)
    assertEquals("ok", d.reason)
    assertEquals(45.0, d.distanceMeters, 1.0)
  }

  @Test
  fun `ponto com precisao acima do limite e descartado`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 15.0))
    val d = f.offer(pt(45, 3_000, speed = 15.0, accuracy = 30.0))
    assertFalse(d.accepted)
    assertEquals("accuracy", d.reason)
  }

  @Test
  fun `salto impossivel e descartado`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 5.0))
    val d = f.offer(pt(2_000, 3_000, speed = 5.0)) // teleportou 2 km
    assertFalse(d.accepted)
    assertEquals("jump", d.reason)
  }

  @Test
  fun `tres saltos seguidos trocam a ancora e recuperam`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 5.0))

    var last = f.offer(pt(2_000, 3_000, speed = 5.0))
    assertEquals("jump", last.reason)

    last = f.offer(pt(4_000, 6_000, speed = 5.0))
    assertEquals("jump", last.reason)

    last = f.offer(pt(6_000, 9_000, speed = 5.0))
    assertTrue(last.reason, last.accepted)
    assertEquals("recovered-anchor", last.reason)
    assertEquals(0.0, last.distanceMeters, 0.0001)
  }

  @Test
  fun `perda de sinal longa vira nova ancora com distancia zero`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 10.0))
    // 2 minutos depois (tunel): nao pode somar os ~1200 m do "buraco".
    val d = f.offer(pt(1_200, 120_000, speed = 10.0))
    assertTrue(d.reason, d.accepted)
    assertEquals("gap-anchor", d.reason)
    assertEquals(0.0, d.distanceMeters, 0.0001)
  }

  @Test
  fun `ponto fora de ordem temporal e descartado`() {
    val f = PointFilter()
    f.offer(pt(0, 1_000, speed = 10.0))
    val d = f.offer(pt(30, 500, speed = 10.0)) // timestamp anterior
    assertFalse(d.accepted)
    assertEquals("out-of-order", d.reason)
  }

  @Test
  fun `velocidade desconhecida nao bloqueia o ponto`() {
    val f = PointFilter()
    f.offer(pt(0, 0)) // speed = -1 (desconhecida)
    val d = f.offer(pt(40, 3_000)) // tambem desconhecida
    assertTrue(d.reason, d.accepted)
    assertEquals(40.0, d.distanceMeters, 1.0)
  }

  @Test
  fun `reset volta o filtro ao estado inicial`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 15.0))
    f.offer(pt(45, 3_000, speed = 15.0))
    f.reset()
    val d = f.offer(pt(90, 6_000, speed = 15.0))
    assertEquals("first-point", d.reason)
    assertEquals(0.0, d.distanceMeters, 0.0001)
  }

  @Test
  fun `soma de dez segundos de moto a 15 m por s da 150 m`() {
    val f = PointFilter()
    var total = 0.0
    var t = 0L
    var meters = 0.0
    // 5 pontos = 4 intervalos de 2,5 s: 4 x 37,5 m = 150 m. Com 4 pontos seriam
    // so 3 intervalos (112,5 m), porque o primeiro ponto vira ancora e nao soma.
    repeat(5) {
      val d = f.offer(pt(meters, t, speed = 15.0))
      if (d.accepted) total += d.distanceMeters
      meters += 37.5
      t += 2_500
    }
    assertEquals(150.0, total, 2.0)
  }
}