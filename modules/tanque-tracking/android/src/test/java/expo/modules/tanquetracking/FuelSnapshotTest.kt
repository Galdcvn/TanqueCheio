package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Formulas do alerta de reserva em Kotlin, espelhando `src/fuel/engine.ts`.
 *
 * Motivo de estes testes existirem: o JS tem uma suite grande para o motor, mas
 * o Android nao roda vitest. Esta classe cobre a unica parte do motor que
 * existe em Kotlin — e o que roda com o app fechado, ou seja, o que o usuario
 * mais depende e que menos seria testado.
 */
class FuelSnapshotTest {

  private fun snapshot(
    referenceLiters: Double = 11.6,
    referenceOdometer: Double = 0.0,
    consumption: Double = 31.0,
    reserve: Double = 1.5,
    capacity: Double = 11.6
  ) = FuelSnapshot(referenceLiters, referenceOdometer, consumption, reserve, capacity)

  @Test
  fun `estado inicial assume tanque cheio no odometro zero`() {
    val s = snapshot()
    assertEquals(11.6, s.litersRemaining(0.0), 1e-9)
  }

  @Test
  fun `consumo de 31 km por litro`() {
    val s = snapshot()
    // 310 km / 31 = 10 L consumidos, restam 1,6 L.
    assertEquals(1.6, s.litersRemaining(310_000.0), 1e-6)
  }

  @Test
  fun `nunca devolve negativo`() {
    val s = snapshot()
    assertEquals(0.0, s.litersRemaining(1_000_000.0), 1e-9)
  }

  @Test
  fun `nunca devolve mais que a capacidade`() {
    // Referencia de 20 L com tanque de 11,6 L: o clamp de cima impede erro.
    val s = snapshot(referenceLiters = 20.0, capacity = 11.6)
    assertEquals(11.6, s.litersRemaining(0.0), 1e-9)
  }

  @Test
  fun `odometro menor que a referencia nao gera distancia negativa`() {
    val s = snapshot(referenceOdometer = 500_000.0)
    // 100 km "antes" da referencia: o resultado e o proprio nivel de referencia.
    assertEquals(11.6, s.litersRemaining(400_000.0), 1e-9)
  }

  @Test
  fun `consumo zero ou invalido nao quebra o calculo`() {
    val s = snapshot(consumption = 0.0)
    assertEquals(11.6, s.litersRemaining(310_000.0), 1e-9)
  }

  @Test
  fun `autonomia e o restante vezes o consumo`() {
    val s = snapshot(consumption = 25.0, reserve = 1.5)
    val remaining = s.litersRemaining(200_000.0) // 8 L usados, 3,6 L restantes
    assertEquals(3.6, remaining, 1e-6)
    assertTrue(remaining * s.consumptionKmPerLiter > 0)
  }
}
