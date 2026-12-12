package expo.modules.tanquetracking

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val REQ_POST_NOTIFICATIONS = 9101

/**
 * Ponte JS -> foreground service.
 *
 * O JS nunca segura referencia ao service: ele so manda um Intent start/stop e
 * le o estado de [TrackingState]. Assim o ciclo de vida do rastreamento pertence
 * ao Android, nao ao runtime JavaScript.
 */
class TanqueTrackingModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TanqueTracking")

    Events("onStatusChange")

    // O service nao tem referencia do modulo (ele sobrevive ao JS), entao o
    // modulo se registra como listener e traduz as mudancas para eventos JS.
    OnCreate {
      TrackingBus.addListener { sendEvent("onStatusChange", TrackingState.toMap()) }
    }

    OnDestroy {
      TrackingBus.removeListener()
    }

    AsyncFunction("start") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")

      if (TrackingState.isRunning) return@AsyncFunction TrackingState.toMap()

      // Checagem antecipada: devolve erro legivel ao JS em vez de uma
      // SecurityException opaca vinda do startForegroundService.
      val missing = missingPermissions()
      if (missing.isNotEmpty()) {
        TrackingState.fail("Permissoes ausentes: ${missing.joinToString(", ")}")
        sendEvent("onStatusChange", TrackingState.toMap())
        return@AsyncFunction TrackingState.toMap()
      }

      val intent = Intent(context, TrackingService::class.java)
        .setAction(ACTION_START)
      // startForegroundService exige que o service chame startForeground() em
      // ate ~5s, senao o Android mata o processo com
      // ForegroundServiceDidNotStartInTimeException.
      ContextCompat.startForegroundService(context, intent)
      TrackingState.toMap()
    }

    AsyncFunction("stop") {
      val context = appContext.reactContext
      if (context != null) {
        val intent = Intent(context, TrackingService::class.java)
          .setAction(ACTION_STOP)
        // startService (e nao stopService) porque o service ja esta em foreground
        // e ele precisa rodar o onStartCommand para fechar o trecho antes de sair.
        context.startService(intent)
      }
      TrackingState.toMap()
    }

    // Sincrona de proposito: a UI monta o botao Iniciar/Parar e precisa do estado
    // no primeiro render, sem esperar um Promise.
    Function("isRunning") {
      TrackingState.isRunning
    }

    AsyncFunction("getStatus") {
      TrackingState.toMap()
    }

    AsyncFunction("getTrips") { limit: Int ->
      appContext.reactContext?.let { TrackingStore.get(it).listTrips(limit) } ?: emptyList<Any>()
    }

    AsyncFunction("getTripPoints") { tripId: String ->
      appContext.reactContext?.let { TrackingStore.get(it).getTripPoints(tripId) } ?: emptyList<Any>()
    }

    AsyncFunction("getStats") {
      val ctx = appContext.reactContext
      if (ctx == null) {
        emptyMap<String, Any>()
      } else {
        val db = TrackingStore.get(ctx)
        mapOf(
          "totalDistanceMeters" to db.odometerMeters(),
          "gpsDistanceMeters" to db.gpsDistanceMeters(),
          "manualDistanceMeters" to db.manualDistanceMeters(),
          "pointsStored" to db.pointsCount(),
          "activeVehicleId" to db.activeVehicleId()
        )
      }
    }

    AsyncFunction("getFuelStatus") {
      val ctx = appContext.reactContext
      if (ctx == null) {
        mapOf("litersRemaining" to 0.0, "kmEstimated" to 0.0)
      } else {
        val db = TrackingStore.get(ctx)
        val snapshot = FuelSnapshot.read(db)
        val odo = db.odometerMeters()
        val liters = snapshot.litersRemaining(odo)
        val kmEst = if (snapshot.consumptionKmPerLiter > 0) liters * snapshot.consumptionKmPerLiter else 0.0
        mapOf("litersRemaining" to liters, "kmEstimated" to kmEst)
      }
    }

    AsyncFunction("listVehicles") {
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Any>()
      TrackingStore.get(ctx).listVehicles()
    }

    AsyncFunction("getActiveVehicle") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      TrackingStore.get(ctx).getActiveVehicle()
    }

    AsyncFunction("setActiveVehicle") { id: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      val db = TrackingStore.get(ctx)
      db.setActiveVehicle(id)
      db.getActiveVehicle()
    }

    AsyncFunction("createVehicle") { params: Map<String, Any?> ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")
      val id = (params["id"] as? String) ?: java.util.UUID.randomUUID().toString()
      val name = (params["name"] as? String) ?: "Veículo"
      val type = (params["type"] as? String) ?: "moto"
      val tankCapacityLiters = (params["tankCapacityLiters"] as? Number)?.toDouble() ?: 11.6
      val initialKmPerLiter = (params["initialKmPerLiter"] as? Number)?.toDouble() ?: 31.0
      val reserveThresholdLiters = (params["reserveThresholdLiters"] as? Number)?.toDouble() ?: 1.5
      val consumptionOverrideKmPerLiter = (params["consumptionOverrideKmPerLiter"] as? Number)?.toDouble()
      val calibrationWindow = (params["calibrationWindow"] as? Number)?.toInt() ?: 5
      val minCalibrationDistanceKm = (params["minCalibrationDistanceKm"] as? Number)?.toDouble() ?: 50.0
      val odometerInitialMeters = (params["odometerInitialMeters"] as? Number)?.toDouble() ?: 0.0
      val isDefault = (params["isDefault"] as? Boolean) ?: false

      TrackingStore.get(ctx).createVehicle(
        id, name, type, tankCapacityLiters, initialKmPerLiter, reserveThresholdLiters,
        consumptionOverrideKmPerLiter, calibrationWindow, minCalibrationDistanceKm, odometerInitialMeters, isDefault
      )
    }

    AsyncFunction("updateVehicle") { params: Map<String, Any?> ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")
      val id = (params["id"] as? String) ?: throw IllegalArgumentException("id e obrigatorio")
      val name = (params["name"] as? String) ?: "Veículo"
      val type = (params["type"] as? String) ?: "moto"
      val tankCapacityLiters = (params["tankCapacityLiters"] as? Number)?.toDouble() ?: 11.6
      val initialKmPerLiter = (params["initialKmPerLiter"] as? Number)?.toDouble() ?: 31.0
      val reserveThresholdLiters = (params["reserveThresholdLiters"] as? Number)?.toDouble() ?: 1.5
      val consumptionOverrideKmPerLiter = (params["consumptionOverrideKmPerLiter"] as? Number)?.toDouble()
      val calibrationWindow = (params["calibrationWindow"] as? Number)?.toInt() ?: 5
      val minCalibrationDistanceKm = (params["minCalibrationDistanceKm"] as? Number)?.toDouble() ?: 50.0
      val odometerInitialMeters = (params["odometerInitialMeters"] as? Number)?.toDouble() ?: 0.0
      val isDefault = (params["isDefault"] as? Boolean) ?: false

      TrackingStore.get(ctx).updateVehicle(
        id, name, type, tankCapacityLiters, initialKmPerLiter, reserveThresholdLiters,
        consumptionOverrideKmPerLiter, calibrationWindow, minCalibrationDistanceKm, odometerInitialMeters, isDefault
      )
    }

    AsyncFunction("deleteVehicle") { id: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction
      TrackingStore.get(ctx).deleteVehicle(id)
    }

    AsyncFunction("getSetting") { key: String ->
      appContext.reactContext?.let { TrackingStore.get(it).getSetting(key) }
    }

    AsyncFunction("setSetting") { key: String, value: String ->
      appContext.reactContext?.let { TrackingStore.get(it).setSetting(key, value) }
    }

    AsyncFunction("addRefuel") { liters: Double, isFull: Boolean, odometerMeters: Double, totalCost: Double? ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")
      val now = System.currentTimeMillis()
      val id = java.util.UUID.randomUUID().toString()
      TrackingStore.get(ctx).addRefuel(id, now, liters, isFull, odometerMeters, totalCost)
      mapOf(
        "id" to id,
        "createdAt" to now,
        "liters" to liters,
        "isFull" to isFull,
        "odometerMeters" to odometerMeters,
        "totalCost" to totalCost
      )
    }

    AsyncFunction("listRefuels") { limit: Int ->
      appContext.reactContext?.let { TrackingStore.get(it).listRefuels(limit) } ?: emptyList<Any>()
    }

    AsyncFunction("listRefuels") { limit: Int, vehicleId: String? ->
      appContext.reactContext?.let { TrackingStore.get(it).listRefuels(limit, vehicleId) } ?: emptyList<Any>()
    }

    AsyncFunction("updateRefuel") { id: String, liters: Double, isFull: Boolean, odometerMeters: Double, totalCost: Double? ->
      appContext.reactContext?.let {
        TrackingStore.get(it).updateRefuel(id, liters, isFull, odometerMeters, totalCost)
      }
    }

    AsyncFunction("addAdjustment") { litersSet: Double, odometerMeters: Double ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")
      val now = System.currentTimeMillis()
      val id = java.util.UUID.randomUUID().toString()
      TrackingStore.get(ctx).addAdjustment(id, now, litersSet, odometerMeters)
      mapOf(
        "id" to id,
        "createdAt" to now,
        "litersSet" to litersSet,
        "odometerMeters" to odometerMeters
      )
    }

    AsyncFunction("listAdjustments") { limit: Int ->
      appContext.reactContext?.let {
        TrackingStore.get(it).listAdjustments(limit)
      } ?: emptyList<Any>()
    }

    AsyncFunction("softDelete") { table: String, id: String ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")
      // Whitelist: o JS nao pode passar nome de tabela livre. "settings" fica
      // de fora de proposito — a coluna deleted_at nao existe nessa tabela e o
      // UPDATE quebraria com "no such column".
      val safeTable = when (table) {
        "trips", "refuels", "tank_adjustments", "manual_distances" -> table
        else -> throw IllegalArgumentException("table invalida: $table")
      }
      TrackingStore.get(ctx).softDelete(safeTable, id)
    }

    /**
     * Pega um registro especifico. O JS le listas inteiras e filtra, o que
     * simplesmente nao existe para registros grandes: 200 abastecimentos sao
     * 200 linhas de banco para cada leitura do painel.
     */
    AsyncFunction("getRefuel") { id: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      TrackingStore.get(ctx).getRefuel(id)
    }

    AsyncFunction("getAdjustment") { id: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      TrackingStore.get(ctx).getAdjustment(id)
    }

    /**
     * Quantos registros ainda nao subiram para o servidor da Fase 4.
     *
     * Toda escrita põe synced = 0 e a contagem ignora os registros com
     * deleted_at (esses sao exclusoes que ainda precisam propagar). Por enquanto
     * e so bookkeeping: nenhuma requisicao sai do dispositivo.
     */
    /**
     * POST_NOTIFICATIONS (Android 13+). expo-notifications resolveria isso, mas
     * a unica permissao que este app pede alem de localizacao e esta, e pedir
     * o pacote inteiro por causa dela nao compensa. Abaixo de 13, o sistema
     * concede implicitamente e o app nao tem o que perguntar.
     */
    Function("hasNotificationPermission") {
      val ctx = appContext.reactContext
      if (ctx == null) {
        true
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ContextCompat.checkSelfPermission(
          ctx,
          Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
      } else {
        true
      }
    }

    AsyncFunction("requestNotificationPermission") {
      val ctx = appContext.reactContext
        ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return@AsyncFunction true
      if (
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED
      ) {
        return@AsyncFunction true
      }

      val activity = appContext.currentActivity ?: return@AsyncFunction false
      ActivityCompat.requestPermissions(
        activity,
        arrayOf(Manifest.permission.POST_NOTIFICATIONS),
        REQ_POST_NOTIFICATIONS
      )
      // O resultado chega no callback; quem chama precisa reler
      // hasNotificationPermission() depois.
      false
    }

    AsyncFunction("addManualDistance") { meters: Double, odometerMeters: Double ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("Contexto React indisponivel")
      val now = System.currentTimeMillis()
      val id = java.util.UUID.randomUUID().toString()
      TrackingStore.get(ctx).addManualDistance(id, now, meters, odometerMeters)
      mapOf(
        "id" to id,
        "createdAt" to now,
        "meters" to meters,
        "odometerMeters" to odometerMeters
      )
    }

    AsyncFunction("listManualDistances") { limit: Int ->
      appContext.reactContext?.let {
        TrackingStore.get(it).listManualDistances(limit)
      } ?: emptyList<Any>()
    }

    AsyncFunction("getManualDistance") { id: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      TrackingStore.get(ctx).getManualDistance(id)
    }

    AsyncFunction("updateManualDistance") { id: String, meters: Double, odometerMeters: Double ->
      appContext.reactContext?.let {
        TrackingStore.get(it).updateManualDistance(id, meters, odometerMeters)
      }
    }

    AsyncFunction("getPendingSyncCount") {
      val ctx = appContext.reactContext ?: return@AsyncFunction 0
      TrackingStore.get(ctx).pendingSyncCount()
    }

    /** Zera o contador de pendencia depois de um envio bem-sucedido. */
    AsyncFunction("markSynced") { table: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction
      val safeTable = when (table) {
        "trips", "refuels", "tank_adjustments", "manual_distances", "settings" -> table
        else -> throw IllegalArgumentException("table invalida: $table")
      }
      TrackingStore.get(ctx).markTableSynced(safeTable)
    }

    Function("hasOverlayPermission") {
      val ctx = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Settings.canDrawOverlays(ctx)
      } else {
        true
      }
    }

    AsyncFunction("requestOverlayPermission") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:" + ctx.packageName)
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(intent)
      }
      null
    }

    AsyncFunction("startOverlay") {
      val ctx = appContext.reactContext ?: throw IllegalStateException("Contexto React indisponivel")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) {
        throw IllegalStateException("Permissao de overlay nao concedida")
      }
      val intent = Intent(ctx, OverlayService::class.java)
      ContextCompat.startForegroundService(ctx, intent)
      null
    }

    AsyncFunction("stopOverlay") {
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      val intent = Intent(ctx, OverlayService::class.java)
      ctx.stopService(intent)
      null
    }
  }

  private fun missingPermissions(): List<String> {
    val context = appContext.reactContext ?: return listOf("contexto")
    val required = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      listOf(
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.ACCESS_BACKGROUND_LOCATION,
        Manifest.permission.POST_NOTIFICATIONS
      )
    } else {
      listOf(Manifest.permission.ACCESS_FINE_LOCATION)
    }
    return required.filter {
      ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
    }
  }
}