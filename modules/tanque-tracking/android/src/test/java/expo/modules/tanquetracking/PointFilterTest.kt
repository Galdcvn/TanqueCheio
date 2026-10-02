package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Metros por grau de latitude.
 *
 * Derivado do mesmo raio que o `GeoMath` usa, para o helper montar coordenadas
 * que somem EXATAMENTE a distancia esperada. Com a aproximacao usual
 * (110.574) o haversine devolvia 0,5% a mais e os testes mediam o erro do
 * helper, nao o do filtro.
 */
private const val M_PER_DEG_LAT = Math.PI / 180.0 * 6_371_008.8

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
  fun `buraco de sinal credita a linha reta em vez de zero`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 10.0))
    // Tunel de 2 min. Os ~1200 m do "buraco" sao reais: 10 m/s e velocidade de
    // moto. Antes credito zero, e isso custou 1,6 km numa viagem real de 3,5 km.
    val d = f.offer(pt(1_200, 120_000, speed = 10.0))
    assertTrue(d.reason, d.accepted)
    assertEquals("gap-credited", d.reason)
    assertTrue("credito de buraco tem de ser marcado como estimativa", d.estimated)
    assertEquals(1_200.0, d.distanceMeters, 3.0)
  }

  @Test
  fun `buraco de sinal com velocidade implausivel nao credita nada`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 10.0))
    // 20 km em 60 s = 333 m/s. Isso nao e deslocamento, e fix pulado de pradiao.
    val d = f.offer(pt(20_000, 60_000, speed = 10.0))
    assertTrue(d.reason, d.accepted)
    assertEquals("gap-too-fast", d.reason)
    assertFalse(d.estimated)
    assertEquals(0.0, d.distanceMeters, 0.0001)
    assertEquals(20_000.0, f.droppedMeters, 50.0)
  }

  @Test
  fun `regressao da medicao real - tunel de 172s a 30 km por hora`() {
    // Trecho exato da primeira viagem real: 1.432 m Percorridos em 172 s sem
    // nenhum fix (8,3 m/s). O app antigo descartava os 1,4 km e o odometro
    // fechava 1.285 m quando o Maps media 3.540 m.
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 8.0))
    val d = f.offer(pt(1_432, 172_000, speed = 8.0))
    assertTrue(d.reason, d.accepted)
    assertEquals(1_432.0, d.distanceMeters, 5.0)
    assertEquals(1, f.gapEvents)
    assertEquals(1_432.0, f.estimatedMeters, 5.0)
  }

  @Test
  fun `intervalo longo com velocidade desconhecida nao vira salto`() {
    // `hasSpeed()` do Play Services e intermitente: 18 dos 34 pontos da primeira
    // viagem vieram sem speed. Sem o piso de velocidade na tolerancia, dois
    // pontos sem speed deixavam a tolerancia travada em 55 m nao importando o
    // tempo, e 62% dos pontos eram descartados como "jump".
    val f = PointFilter()
    f.offer(pt(0, 0))          // speed desconhecida
    val d = f.offer(pt(120, 15_000)) // 120 m em 15 s = 8 m/s, plausivel
    assertTrue(d.reason, d.accepted)
    assertEquals("ok", d.reason)
    assertEquals(120.0, d.distanceMeters, 2.0)
  }

  @Test
  fun `contadores de qualidade de sinal acompanham a viagem`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = 8.0))
    f.offer(pt(1_000, 172_000, speed = 8.0)) // buraco creditado
    assertEquals(1, f.gapEvents)
    assertEquals(1_000.0, f.estimatedMeters, 3.0)
    assertEquals(0.0, f.droppedMeters, 0.0001)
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
  fun `reset zera os contadores de buraco da viagem anterior`() {
    val f = PointFilter()
    f.offer(pt(0, 0, speed = -1.0))
    // 60 s sem fix a 1.000 m de distancia: buraco de 16,7 m/s, abaixo do
    // teto de 35 m/s, entao credita.
    val gap = f.offer(pt(1_000, 60_000, speed = -1.0))
    assertTrue(gap.reason, gap.estimated)
    assertEquals(1, f.gapEvents)
    assertTrue(f.estimatedMeters > 900.0)

    // Sem zerar, a viagem seguinte nasceria ja "suja" com o diagnostico
    // anterior e a tela mostraria um aviso que nao pertence a ela.
    f.reset()
    assertEquals(0, f.gapEvents)
    assertEquals(0.0, f.estimatedMeters, 0.0001)
    assertEquals(0.0, f.droppedMeters, 0.0001)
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