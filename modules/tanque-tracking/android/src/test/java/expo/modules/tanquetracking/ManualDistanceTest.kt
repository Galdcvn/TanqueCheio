package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Distância informada à mão (fallback de GPS quebrado).
 *
 * A regra é simples e o teste existe para travar essa regra: a entrada manual
 * é SOMADA ao odômetro do GPS, nunca o substitui. Se fosse um novo zero, todo
 * o histórico de combustível antes dela viraria inválido.
 */
class ManualDistanceTest {

  /** Cópia fiel de TankDbHelper.odometerMeters() (sem a parte do GPS). */
  private fun odometer(gpsMeters: Double, manualMeters: Double): Double =
    maxOf(0.0, gpsMeters) + maxOf(0.0, manualMeters)

  @Test
  fun `entra somada ao odometro do GPS`() {
    assertEquals(1200.0, odometer(1000.0, 200.0), 1e-9)
  }

  @Test
  fun `com GPS parado a distancia manual sozinha move o odometro`() {
    assertEquals(180.0, odometer(0.0, 180.0), 1e-9)
  }

  @Test
  fun `nunca retrocede com valor negativo`() {
    assertEquals(100.0, odometer(100.0, -50.0), 1e-9)
    assertEquals(0.0, odometer(-10.0, 0.0), 1e-9)
  }

  @Test
  fun `acerta o combustivel com o rendimento vigente`() {
    val snapshot = FuelSnapshot(
      referenceLiters = 11.6,
      referenceOdometerMeters = 0.0,
      consumptionKmPerLiter = 31.0,
      reserveThresholdLiters = 1.5,
      capacityLiters = 11.6
    )
    // GPS parado, usuário andou 180 km.
    val remaining = snapshot.litersRemaining(odometer(0.0, 180_000.0))

    // 180 km / 31 km/l = 5,806 L
    assertEquals(11.6 - 180.0 / 31.0, remaining, 1e-6)
    assertTrue(remaining > 0)
  }

  @Test
  fun `acumulado de varias entradas manuais`() {
    // Fim de semana sem sinal, em três paradas.
    val total = odometer(0.0, 90_000.0 + 45_000.0 + 30_000.0)
    assertEquals(165_000.0, total, 1e-9)

    val snapshot = FuelSnapshot(11.6, 0.0, 31.0, 1.5, 11.6)
    assertEquals(11.6 - 165.0 / 31.0, snapshot.litersRemaining(total), 1e-6)
  }

  @Test
  fun `uma entrada manual nao invalida o historico de combustivel`() {
    // Referência de 11,6 L no odômetro 0; a soma manual não pode virar um novo
    // zero que apagaria essa referência.
    val antes = odometer(0.0, 0.0)
    val depois = odometer(0.0, 180_000.0)

    assertEquals(0.0, antes, 1e-9)
    assertTrue(depois > antes)
  }
}
