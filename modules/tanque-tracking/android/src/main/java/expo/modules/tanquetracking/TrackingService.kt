package expo.modules.tanquetracking

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import expo.modules.tanquetracking.widget.TrackingWidgetProvider

private const val TAG = "TanqueTracking"
private const val CHANNEL_ID = "tanque_tracking_channel"
private const val CHANNEL_RESERVE_ID = "tanque_reserve_channel"
private const val NOTIFICATION_ID = 1337
private const val NOTIFICATION_RESERVE_ID = 1338
private const val RESERVE_CHECK_INTERVAL_MS = 30_000L
private const val RESERVE_NOTIFY_COOLDOWN_MS = 300_000L

/**
 * Barramento de eventos do rastreamento (o `object` NAO e o service: e o
 * listener unico que o modulo expo-module conecta ao JS).
 *
 * Nome proprio porque Kotlin nao permite `object` e `class` com o mesmo nome no
 * mesmo pacote, e o service precisa se chamar `TrackingService` para ficar
 * claro no manifest.
 */
object TrackingBus {
  @JvmStatic
  private var listener: ((Map<String, Any?>) -> Unit)? = null

  @JvmStatic
  fun addListener(l: (Map<String, Any?>) -> Unit) {
    listener = l
    // Emite estado atual ao se registrar (pra UI pegar imediatamente o
    // estado caso o service ja esteja rodando entre reloads do bundle).
    l.invoke(TrackingState.toMap())
  }

  @JvmStatic
  fun removeListener() {
    listener = null
  }

  @JvmStatic
  fun emitStatus() {
    listener?.invoke(TrackingState.toMap())
  }
}

const val ACTION_START = "tanque.ACTION_START"
const val ACTION_STOP = "tanque.ACTION_STOP"

/**
 * Foreground service de GPS. É o unico lugar que faz chamada a Play Services/
 * LocationManager e escreve o TrackingState. Sobrevive ao processo JS ser
 * encerrado pelo Android.
 */
class TrackingService : Service() {

  private var fused: FusedLocationSource? = null
  private var lm: LocationManagerSource? = null
  private var store: TankDbHelper? = null
  private var pendingPoints: Int = 0
  private var calibrationFactor: Double = 1.0

  // Checagem periodica de reserva (RF6). Precisa rodar mesmo com o app fechado,
  // entao fica no service e nao em um intervalo do JavaScript.
  private val reserveHandler = Handler(Looper.getMainLooper())
  private val reserveTick = object : Runnable {
    override fun run() {
      checkReserve()
      reserveHandler.postDelayed(this, RESERVE_CHECK_INTERVAL_MS)
    }
  }
  private var lastReserveNotifyAt: Long = 0L
  private var reserveNotified: Boolean = false

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    createReserveChannel()
    store = TrackingStore.get(this)
  }

  override fun onDestroy() {
    reserveHandler.removeCallbacks(reserveTick)
    // Teardown defensivo: se o Android derrubar o service no meio de uma
    // gravacao, o callback de localizacao precisa sair junto, senao o GPS fica
    // ligado sem ninguem medindo — exatamente o oposto da regra "so rastreia
    // depois que o usuario da play".
    releaseSources()
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_START -> startTracking()
      ACTION_STOP -> stopTracking()
      else -> {
        // Regra do projeto: o GPS so liga quando o usuario aperta play. Um
        // Intent nulo chega aqui quando o Android reergue o service por conta
        // propria (START_STICKY depois do processo morrer). Se nao existe fonte
        // de localizacao registrada, ninguem apertou play nesta execucao: o
        // certo e encerrar, em vez de deixar um service zumbi com notificacao
        // de "Rastreando" e GPS ligado.
        if (!TrackingState.isRunning || !hasLiveSource()) {
          Log.w(TAG, "onStartCommand: reerguido sem play (fonte=${hasLiveSource()}), encerrando")
          releaseSources()
          stopSelf()
        }
      }
    }
    // START_STICKY permite que o Android reinicie o service se ele for morto
    // por pouca memoria, mas sem recolocar um trecho ja encerrado.
    return START_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  /** Ha alguma fonte de GPS com callback registrado neste processo? */
  private fun hasLiveSource(): Boolean = fused != null || lm != null

  /** A fonte ativa, qualquer que seja. */
  private fun activeSource(): LocationSource? = fused ?: lm

  /**
   * Copia os contadores de qualidade de sinal do filtro para o estado.
   *
   * O filtro vive dentro da fonte, e a fonte e recriada a cada viagem. O
   * estado e o que vai para o banco e para o JS, entao espelha aqui.
   */
  private fun syncSignalStats() {
    val src = activeSource() ?: return
    TrackingState.estimatedMeters = src.estimatedMeters * calibrationFactor
    TrackingState.gapEvents = src.gapEvents
  }

  /** Solta os callbacks de localizacao. Idempotente. */
  private fun releaseSources() {
    fused?.stop()
    fused = null
    lm?.stop()
    lm = null
  }

  private fun startTracking() {
    if (TrackingState.isRunning) return

    val db = store ?: TrackingStore.get(this).also { store = it }
    // Fator de calibracao do GPS (1.0 = sem ajuste)
    calibrationFactor = db.getSetting("gps_calibration_factor")?.toDoubleOrNull()
      ?.takeIf { it.isFinite() && it > 0.0 } ?: 1.0
    // Recupera trechos que ficaram abertos quando o processo morreu.
    val orphans = db.closeOrphanTrips()
    if (orphans > 0) Log.i(TAG, "startTracking: fechou $orphans trecho(s) orfao(s)")

    // Escolhe a fonte de GPS: tenta Fused (Play Services) e, se indisponivel,
    // cai para LocationManager puro.
    val sourceKind = when (isPlayServicesAvailable()) {
      true -> "fused"
      false -> "locationmanager"
    }
    TrackingState.source = sourceKind

    // Notificacao fixa com acao "Parar". O android exige essa acao para o
    // usuario ter como encerrar o servico em segundo plano de forma clara.
    val notification = buildNotification("Rastreando distancia — em segundo plano", true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ServiceCompat.startForeground(
        this,
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    val vehicleId = db.activeVehicleId()
    val tripId = TrackingState.beginTrip(vehicleId)
    pendingPoints = 0
    db.createTrip(tripId, TrackingState.startedAt, sourceKind, vehicleId)
    TrackingBus.emitStatus()
    TrackingWidgetProvider.updateAllWidgets(this)

    when (sourceKind) {
      "fused" -> {
        fused = FusedLocationSource(this) { event ->
          handleEvent(event)
        }.apply { start() }
      }

      "locationmanager" -> {
        lm = LocationManagerSource(this) { event ->
          handleEvent(event)
        }.apply { start() }
      }

      else -> {
        TrackingState.fail("Nenhuma fonte de localizacao disponivel")
        TrackingBus.emitStatus()
        stopSelf()
        return
      }
    }

    Log.i(TAG, "startTracking: source=$sourceKind trip=$tripId")

    reserveNotified = false
    lastReserveNotifyAt = 0L
    reserveHandler.postDelayed(reserveTick, RESERVE_CHECK_INTERVAL_MS)
  }

  private fun stopTracking() {
    reserveHandler.removeCallbacks(reserveTick)
    clearReserveNotification()

    if (!TrackingState.isRunning) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return
    }

    // Solta o GPS antes de fechar o trecho: enquanto a fonte esta registrada,
    // ela ainda pode empurrar um ultimo ponto para um trecho ja encerrado.
    // Precisa ser DEPOIS de ler os contadores de sinal, porque `stop()` zera o
    // filtro.
    val estimatedMeters = (activeSource()?.estimatedMeters ?: TrackingState.estimatedMeters) * calibrationFactor
    val gapEvents = activeSource()?.gapEvents ?: TrackingState.gapEvents
    releaseSources()

    val tripId = TrackingState.tripId
    val distance = TrackingState.distanceMeters
    val accepted = TrackingState.acceptedPoints
    val rejected = TrackingState.rejectedPoints

    if (tripId != null) {
      // finishTrip grava a distancia final do trecho. Como `totalDistanceMeters`
      // soma as linhas de trips, `lastFlushedDistance` tem de ser zerado ANTES
      // do endTrip para que o proximo odometro nao subtraia um valor que ja
      // esta persistido.
      TrackingState.lastFlushedDistance = distance
      store?.finishTrip(
        tripId,
        System.currentTimeMillis(),
        distance,
        accepted,
        rejected,
        estimatedMeters,
        gapEvents
      )
      Log.i(
        TAG,
        "stopTracking: trecho $tripId gravado com ${distance}m " +
          "($estimatedMeters de estimativa, $gapEvents buracos de sinal)"
      )
    }

    TrackingState.endTrip()
    TrackingBus.emitStatus()
    TrackingWidgetProvider.updateAllWidgets(this)

    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun handleEvent(event: LocationEvent) {
    when (event) {
      is LocationEvent.Error -> {
        val msg = event.message
        Log.w(TAG, "handleEvent: error $msg")
        TrackingState.lastError = msg
        TrackingState.currentSpeedMps = -1.0
        TrackingBus.emitStatus()
        TrackingWidgetProvider.updateAllWidgets(this)
        // Nao encerramos o servico automaticamente por um erro pontual (tunel,
        // perda de sinal): o filtro ja lidou com isso.
      }

      is LocationEvent.Accepted -> {
        TrackingState.distanceMeters += event.distanceMeters * calibrationFactor
        TrackingState.acceptedPoints += 1
        TrackingState.lastError = null
        val speed = event.point.speedMps
        if (speed >= 0) {
          TrackingState.currentSpeedMps = speed
        }

        // Gravamos o ponto imediatamente: se o processo for morto agora, nada
        // do que ja rodamos se perde.
        val tripId = TrackingState.tripId
        if (tripId != null) {
          store?.addPoint(tripId, event.point, event.distanceMeters)
          pendingPoints++
          // O agregado do trecho vai para o disco em lotes, nao a cada ponto,
          // para nao virar uma escrita por segundo.
          if (pendingPoints >= 5) {
            pendingPoints = 0
            syncSignalStats()
            store?.updateTripProgress(
              tripId,
              TrackingState.distanceMeters,
              TrackingState.acceptedPoints,
              TrackingState.rejectedPoints,
              TrackingState.estimatedMeters,
              TrackingState.gapEvents
            )
            TrackingState.lastFlushedDistance = TrackingState.distanceMeters
          }
        }
        TrackingBus.emitStatus()
        TrackingWidgetProvider.updateAllWidgets(this)
      }

      is LocationEvent.Rejected -> {
        TrackingState.rejectedPoints += 1
        if (event.reason == "stationary") {
          TrackingState.currentSpeedMps = 0.0
        }
        TrackingBus.emitStatus()
        TrackingWidgetProvider.updateAllWidgets(this)
      }
    }

    // Atualiza a notificacao com o progresso atual (feedback visivel ao usuario).
    // A cada 5 pontos, para nao comer bateria reescrevendo a notificacao.
    if (TrackingState.acceptedPoints % 5 == 0) {
      val km = TrackingState.distanceMeters / 1000.0
      val text = String.format(
        "%.2f km • %d aceitos • %d rejeitados",
        km,
        TrackingState.acceptedPoints,
        TrackingState.rejectedPoints
      )
      val notification = buildNotification(text, true)
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.notify(NOTIFICATION_ID, notification)
    }
  }

  private fun buildNotification(contentText: String, running: Boolean): Notification {
    val context = this
    val stopIntent = Intent(context, TrackingService::class.java)
      .setAction(ACTION_STOP)
    val stopPendingIntent = PendingIntent.getService(
      context,
      1,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    // Em um modulo local nao temos acesso a R.drawable do app ainda; usamos
    // o icone do sistema para evitar falha de build. Na Parte A isso e suficiente
    // para passar o criterio (notificacao fixa com acao).
    val smallIcon = android.R.drawable.ic_dialog_map

    return NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon)
      .setContentTitle("TanqueCheioMoto — Rastreamento")
      .setContentText(contentText)
      .setOngoing(running)
      .setOnlyAlertOnce(true)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_LOCATION_SHARING)
      .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Parar", stopPendingIntent)
      .build()
  }

  /**
   * RF6: avisa quando o nivel estimado cai abaixo do limite de reserva.
   *
   * Regras de ruido (importante para nao virar-spam de notificacao):
   * - so notifica uma vez por "descida abaixo do limite" (nao a cada 30s);
   * - cooldown de 5 minutos mesmo que o usuario ja tenha posted;
   * - avisa de novo so se o tanque tiver recuperação clara.
   */
  private fun checkReserve() {
    val db = store ?: return
    val snapshot = FuelSnapshot.read(db)
    // odometerMeters() ja inclui as distancias informadas a mao, entao o alerta
    // de reserva funciona igual com GPS medindo ou com o usuario entrando o
    // valor na mao.
    val remaining = snapshot.litersRemaining(db.odometerMeters())

    val now = System.currentTimeMillis()
    val belowLimit = remaining <= snapshot.reserveThresholdLiters
    val cooledDown = now - lastReserveNotifyAt > RESERVE_NOTIFY_COOLDOWN_MS

    if (belowLimit && !reserveNotified && cooledDown) {
      val title = if (remaining <= 0.05) "Tanque vazio" else "Reserva: abasteca"
      val text = String.format(
        "Nivel estimado: %.1f L (limite %.1f L). Autonomia ~%.0f km.",
        remaining,
        snapshot.reserveThresholdLiters,
        remaining * snapshot.consumptionKmPerLiter
      )
      postReserveNotification(title, text)
      reserveNotified = true
      lastReserveNotifyAt = now
      Log.i(TAG, "checkReserve: notificou reserva com ${remaining}L")
      return
    }

    // Voltou acima do limite (voce abasteceu): permite avisar de novo.
    if (!belowLimit) reserveNotified = false
  }

  private fun createReserveChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_RESERVE_ID,
        "Alerta de reserva",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Avisa quando o tanque estimado chega perto do limite"
      }
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.createNotificationChannel(channel)
    }
  }

  private fun postReserveNotification(title: String, text: String) {
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launch?.let {
      PendingIntent.getActivity(
        this, 0, it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    val notification = NotificationCompat.Builder(this, CHANNEL_RESERVE_ID)
      .setSmallIcon(android.R.drawable.ic_dialog_alert)
      .setContentTitle(title)
      .setContentText(text)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
      .apply { if (contentIntent != null) setContentIntent(contentIntent) }
      .build()

    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(NOTIFICATION_RESERVE_ID, notification)
  }

  private fun clearReserveNotification() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.cancel(NOTIFICATION_RESERVE_ID)
    reserveNotified = false
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Rastreamento de viagem",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Notificacao fixa para rastreamento em segundo plano"
      }
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.createNotificationChannel(channel)
    }
  }

  private fun isPlayServicesAvailable(): Boolean {
    val availability = GoogleApiAvailability.getInstance()
    val result = availability.isGooglePlayServicesAvailable(this)
    return result == ConnectionResult.SUCCESS
  }
}