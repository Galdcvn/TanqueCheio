package expo.modules.tanquetracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * O odometro do app e a soma das distâncias de todos os trechos. Um bug real
 * contava a parte do trecho em andamento duas vezes (a que já estava no banco e
 * a que ainda estava só em memória), inflando a distância.
 *
 * Aqui testamos a fórmula isolada, porque `TankDbHelper` precisa de um Context
 * Android e não roda na JVM. A fórmula é a mesma em `TrackingStore.odometerMeters`.
 */
class OdometerTest {

  /** Cópia fiel de TrackingStore.odometerMeters(). */
  private fun odometer(
    persisted: Double,
    inMemory: Double,
    lastFlushed: Double,
    running: Boolean
  ): Double {
    if (!running) return persisted
    val pending = inMemory - lastFlushed
    return persisted + maxOf(0.0, pending)
  }

  @Test
  fun `trecho em andamento soma apenas o que ainda nao foi gravado`() {
    // Banco tem 1000 m de trechos antigos. O trecho atual tem 240 m em memória,
    // dos quais 200 já foram para o banco.
    val total = odometer(persisted = 1000.0 + 200.0, inMemory = 240.0, lastFlushed = 200.0, running = true)
    assertEquals(1240.0, total, 1e-9)
  }

  @Test
  fun `sem parcela pendente o odometro e so a soma do banco`() {
    val total = odometer(persisted = 1200.0, inMemory = 200.0, lastFlushed = 200.0, running = true)
    assertEquals(1200.0, total, 1e-9)
  }

  @Test
  fun `odometro nunca fica abaixo do que ja esta no banco`() {
    // lastFlushed corrompido (maior que a distancia em memoria) nao pode
    // fazer o odometro retroceder.
    val total = odometer(persisted = 1000.0, inMemory = 50.0, lastFlushed = 200.0, running = true)
    assertEquals(1000.0, total, 1e-9)
  }

  @Test
  fun `com o servico parado usa apenas o banco`() {
    val total = odometer(persisted = 1000.0, inMemory = 9999.0, lastFlushed = 0.0, running = false)
    assertEquals(1000.0, total, 1e-9)
  }

  @Test
  fun `acumulado ao longo de um trecho longo`() {
    // Simula 50 flushes de 10 m num trecho de 500 m. O odometro tem de ficar
    // sempre igual a (persistido + em memoria), sem degraus.
    var persisted = 3000.0
    var inMemory = 0.0
    var lastFlushed = 0.0

    for (step in 1..50) {
      inMemory += 10.0
      if (step % 5 == 0) {
        persisted = persisted - lastFlushed + inMemory
        lastFlushed = inMemory
      }
      val total = odometer(persisted, inMemory, lastFlushed, running = true)
      assertTrue("odometro regrediu no passo $step", total >= 3000.0 + inMemory - 1e-6)
      assertEquals(3000.0 + inMemory, total, 1e-6)
    }
    // 50 passos de 10 m.
    assertEquals(500.0, inMemory, 1e-9)
  }
}
