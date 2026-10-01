package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GeoMathTest {

  @Test
  fun `distancia zero para o mesmo ponto`() {
    assertEquals(0.0, GeoMath.haversineMeters(-23.55, -46.63, -23.55, -46.63), 0.001)
  }

  @Test
  fun `um grau de latitude vale cerca de 111 km`() {
    val d = GeoMath.haversineMeters(0.0, 0.0, 1.0, 0.0)
    assertEquals(111_194.9, d, 1.0)
  }

  @Test
  fun `distancia e simetrica`() {
    val ab = GeoMath.haversineMeters(-23.5505, -46.6333, -23.4505, -46.5333)
    val ba = GeoMath.haversineMeters(-23.4505, -46.5333, -23.5505, -46.6333)
    assertEquals(ab, ba, 0.0001)
  }

  @Test
  fun `distancia curta de moto em 3 segundos a 15 m por s`() {
    // 45 m percorridos: sobe ~45 m em latitude.
    val d = GeoMath.haversineMeters(0.0, 0.0, 0.0 + (45.0 / 110_574.0), 0.0)
    assertEquals(45.0, d, 0.5)
  }

  @Test
  fun `haversine e estavel para pontos muito proximos`() {
    // ~11 cm de norte: a versao ingenua de dist^2 em X/Y perderia precisao.
    val d = GeoMath.haversineMeters(-23.5505, -46.6333, -23.5505 + (0.11 / 110_574.0), -46.6333)
    assertTrue("deveria ser ~0,11 m mas foi $d", d in 0.05..0.20)
  }
}