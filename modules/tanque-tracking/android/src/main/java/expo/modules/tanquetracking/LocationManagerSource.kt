package expo.modules.tanquetracking

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import androidx.core.content.ContextCompat

/**
 * Fonte alternativa usando apenas a API do Android (sem Google Play Services).
 * Usada quando o aparelho nao tem GMS ou quando o Fused falha em campo.
 */
class LocationManagerSource(
  private val context: Context,
  private val onEvent: (LocationEvent) -> Unit
) : LocationSource {

  private val manager =
    context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

  private val filter = PointFilter()

  private val listener = object : LocationListener {
    override fun onLocationChanged(location: Location) {
      val gp = GeoPoint(
        latitude = location.latitude,
        longitude = location.longitude,
        accuracyMeters = if (location.hasAccuracy()) location.accuracy.toDouble() else -1.0,
        speedMps = if (location.hasSpeed()) location.speed.toDouble() else -1.0,
        bearingDegrees = if (location.hasBearing()) location.bearing.toDouble() else 0.0,
        // `location.time` ja e o instante do fix em epoch ms.Usar
        // System.currentTimeMillis() aqui registraria a hora de chegada do
        // callback, e nao a do fix — em modo save-battery (varios minutos
        // entre pontos) o intervalo de tempo do filtro ficaria errado.
        timestampMillis = if (location.time > 0) location.time else System.currentTimeMillis()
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

    // API < 30 exige implementacao; vazias porque nao usamos.
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}
  }

  override fun start() {
    if (
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION
      ) != PackageManager.PERMISSION_GRANTED
    ) {
      onEvent(LocationEvent.Error("FINE_LOCATION ausente"))
      return
    }

    val gpsEnabled = try {
      manager.isProviderEnabled(LocationManager.GPS_PROVIDER)
    } catch (t: Throwable) {
      false
    }
    if (!gpsEnabled) {
      onEvent(LocationEvent.Error("GPS desligado nas Settings"))
      return
    }

    try {
      manager.requestLocationUpdates(
        LocationManager.GPS_PROVIDER,
        2000L,
        0f,
        listener,
        Looper.getMainLooper()
      )
      // NETWORK_PROVIDER como segunda via: sem GMS ele costuma ser a unica
      // fonte razoavel dentro de cidade (a GPS pura e lenta e Castanha de
      // points). Erros aqui sao ignorados de proposito: GPS ja esta pedido e
      // a fonte e um complemento, nao o caminho principal.
      try {
        manager.requestLocationUpdates(
          LocationManager.NETWORK_PROVIDER,
          5000L,
          0f,
          listener,
          Looper.getMainLooper()
        )
      } catch (t: Throwable) {
        // sem provider de rede: segue so com GPS
      }
    } catch (t: SecurityException) {
      onEvent(LocationEvent.Error("SecurityException no GPS_PROVIDER: ${t.message}"))
    }
  }

  override fun stop() {
    try {
      manager.removeUpdates(listener)
    } catch (t: Throwable) {
    }
    filter.reset()
  }

  override val estimatedMeters: Double
    get() = filter.estimatedMeters

  override val gapEvents: Int
    get() = filter.gapEvents
}