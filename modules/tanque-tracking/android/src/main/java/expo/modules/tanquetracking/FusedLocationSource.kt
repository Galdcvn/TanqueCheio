package expo.modules.tanquetracking

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Looper
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority

/** Fonte baseada em FusedLocationProviderClient (Play Services). */
class FusedLocationSource(
  private val context: Context,
  private val onEvent: (LocationEvent) -> Unit
) : LocationSource {

  private val fused: FusedLocationProviderClient =
    LocationServices.getFusedLocationProviderClient(context)

  private val filter = PointFilter()

  private val callback = object : LocationCallback() {
    /**
     * `LocationResult` pode trazer VARIOS pontos de uma vez (batch, comum quando
     * o app volta do segundo plano ou reconecta). Ler so `lastLocation`
     * descartaria o resto e subestimaria a distancia.
     *
     * Do ponto mais antigo para o mais novo, porque o filtro depende da ordem
     * e da velocidade entre pontos consecutivos.
     */
    override fun onLocationResult(result: LocationResult) {
      // `getLocations()` e @NonNull no Play Services 21.x, entao so resta o
      // caso vazio. Checar `== null` aqui e codigo morto e o compilador avisa.
      val points = result.locations
      if (points.isEmpty()) return

      for (location in points) {
        val gp = GeoPoint(
          latitude = location.latitude,
          longitude = location.longitude,
          accuracyMeters = location.accuracy.toDouble(),
          speedMps = if (location.hasSpeed()) location.speed.toDouble() else -1.0,
          bearingDegrees = if (location.hasBearing()) location.bearing.toDouble() else 0.0,
          timestampMillis = location.time
        )
        val d = filter.offer(gp)
        if (d.accepted) {
          onEvent(
            LocationEvent.Accepted(
              point = gp,
              distanceMeters = d.distanceMeters,
              reason = d.reason,
              estimated = d.estimated
            )
          )
        } else {
          onEvent(LocationEvent.Rejected(point = gp, reason = d.reason))
        }
      }
    }
  }

  override fun start() {
    if (!hasFineLocation()) {
      onEvent(LocationEvent.Error("FINE_LOCATION ausente"))
      return
    }

    // `setMaxUpdateDelayMillis(0)` desliga o agrupamento em lotes. Estava em
    // 5000ms, e na medicao real a primeira viagem teve intervalo mediano de
    // 6,9s contra os 2s pedidos — o provider estava entregando em pacotes.
    // Isso nao era a causa do erro de distancia (o filtro era), mas alonga o
    // intervalo e piora a corda-vs-curva.
    val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2000L)
      .setMinUpdateIntervalMillis(1000L)
      .setWaitForAccurateLocation(false)
      .setMaxUpdateDelayMillis(0L)
      .build()

    fused.requestLocationUpdates(request, callback, Looper.getMainLooper())
      .addOnFailureListener { e ->
        onEvent(LocationEvent.Error("Fused falhou: ${e.localizedMessage ?: e.javaClass.simpleName}"))
      }
  }

  override fun stop() {
    try {
      fused.removeLocationUpdates(callback)
    } catch (t: Throwable) {
    }
    filter.reset()
  }

  override val estimatedMeters: Double
    get() = filter.estimatedMeters

  override val gapEvents: Int
    get() = filter.gapEvents

  private fun hasFineLocation(): Boolean =
    ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.ACCESS_FINE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
}