package expo.modules.tanquetracking

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.util.Log

private const val TAG = "TanqueTracking"

/**
 * Banco local do app. FONTE UNICA DA VERDADE: e o Kotlin quem abre e escreve,
 * e o JS le via modulo. Deliberadamente NAO usamos expo-sqlite aqui porque ele
 * abriria uma segunda conexao (libsqlite propia em filesDir/SQLite) no mesmo
 * arquivo, o que traz risco de "database is locked" e divergencia de WAL.
 *
 * Colunas `updated_at` / `deleted_at` ja existem desde o inicio porque a Fase 4
 * sincroniza por last-write-wins; sem elas seria uma migracao sobre dados reais.
 */
object TrackingStore {
  const val DB_NAME = "tanque.db"
  const val DB_VERSION = 6

  @Volatile
  private var helper: TankDbHelper? = null

  fun get(context: Context): TankDbHelper =
    helper ?: synchronized(this) {
      helper ?: TankDbHelper(context.applicationContext).also { helper = it }
    }
}

class TankDbHelper(context: Context) :
  SQLiteOpenHelper(context, TrackingStore.DB_NAME, null, TrackingStore.DB_VERSION) {

  init {
    // WAL: permite que uma leitura (tela) nao trave uma escrita (ponto novo).
    setWriteAheadLoggingEnabled(true)
  }

  /**
   * Se outra thread travar a escrita, espera ate 5s em vez de falhar na hora.
   *
   * O PRAGMA tem que ir por `rawQuery`, nunca por `execSQL`. `execSQL` no
   * Android recusa qualquer statement que devolve linha, e `PRAGMA busy_timeout
   * = N` devolve o valor novo. Com `execSQL` ele estoura
   * `SQLiteException: Queries can be performed using SQLiteDatabase query or
   * rawQuery methods only` DENTRO do onConfigure — ou seja, no primeiro acesso
   * ao banco. Como o helper nunca chega a inicializar, toda chamada posterior
   * (listRefuels, setSetting, getStats...) falha com o mesmo erro, o que faz
   * o problema aparecer como se fosse de varias funcoes quando e uma so.
   */
  override fun onConfigure(db: SQLiteDatabase) {
    db.rawQuery("PRAGMA busy_timeout = 5000", null).use { c -> c.moveToFirst() }
  }

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'moto',
        tank_capacity_liters REAL NOT NULL DEFAULT 11.6,
        initial_km_per_liter REAL NOT NULL DEFAULT 31,
        reserve_threshold_liters REAL NOT NULL DEFAULT 1.5,
        consumption_override_km_per_liter REAL,
        calibration_window INTEGER NOT NULL DEFAULT 5,
        min_calibration_distance_km REAL NOT NULL DEFAULT 50,
        odometer_initial_meters REAL NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        synced INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        distance_meters REAL NOT NULL DEFAULT 0,
        accepted_points INTEGER NOT NULL DEFAULT 0,
        rejected_points INTEGER NOT NULL DEFAULT 0,
        source TEXT,
        estimated_meters REAL NOT NULL DEFAULT 0,
        gap_events INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        synced INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS gps_points (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trip_id TEXT NOT NULL,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        accuracy REAL,
        speed REAL,
        bearing REAL,
        timestamp INTEGER NOT NULL,
        distance_from_prev REAL
      )
      """.trimIndent()
    )
    db.execSQL(
      "CREATE INDEX IF NOT EXISTS idx_points_trip ON gps_points(trip_id, timestamp)"
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS refuels (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT,
        created_at INTEGER NOT NULL,
        liters REAL NOT NULL,
        is_full INTEGER NOT NULL DEFAULT 0,
        odometer_meters REAL,
        total_cost REAL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        synced INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS manual_distances (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT,
        created_at INTEGER NOT NULL,
        meters REAL NOT NULL,
        odometer_meters REAL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        synced INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS tank_adjustments (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT,
        created_at INTEGER NOT NULL,
        liters_set REAL NOT NULL,
        odometer_meters REAL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        synced INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        synced INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )
  }

  /**
   * Cada passo de migracao e um `if (oldVersion < N)`. Nunca edite uma versao ja
   * publicada: acrescente a proxima versao e escreva o passo novo.
   */
  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    Log.w(TAG, "onUpgrade $oldVersion -> $newVersion")

    // v1 -> v2: coluna synced para preparar a Fase 4 (last-write-wins).
    if (oldVersion < 2) {
      listOf("trips", "refuels", "tank_adjustments").forEach { table ->
        db.execSQL("ALTER TABLE $table ADD COLUMN synced INTEGER NOT NULL DEFAULT 0")
      }
    }

    // v2 -> v3: distancias informadas a mao (fallback quando o GPS falha).
    if (oldVersion < 3) {
      db.execSQL(
        """
        CREATE TABLE IF NOT EXISTS manual_distances (
          id TEXT PRIMARY KEY NOT NULL,
          created_at INTEGER NOT NULL,
          meters REAL NOT NULL,
          odometer_meters REAL,
          updated_at INTEGER NOT NULL,
          deleted_at INTEGER,
          synced INTEGER NOT NULL DEFAULT 0
        )
        """.trimIndent()
      )
    }

    // v3 -> v4: quanto da viagem foi estimativa por buraco de sinal, e quantos
    // buracos foram. Sem isso a tela nao conseguia avisar "esta viagem mediu
    // 1,4 km no escuro" — o erro era invisivel e o usuario so percebia comparando
    // com o Maps depois.
    if (oldVersion < 4) {
      db.execSQL("ALTER TABLE trips ADD COLUMN estimated_meters REAL NOT NULL DEFAULT 0")
      db.execSQL("ALTER TABLE trips ADD COLUMN gap_events INTEGER NOT NULL DEFAULT 0")
    }

    // v4 -> v5: valor pago no abastecimento (R$) para calcular R$/L e estimar
    // o custo do proximo abastecimento. Nullable para manter registros antigos.
    if (oldVersion < 5) {
      db.execSQL("ALTER TABLE refuels ADD COLUMN total_cost REAL")
    }

    // v5 -> v6: multi-veículo. Cria tabela de veículos, associa registros
    // existentes ao "Veículo 1" (migração segura, sem perda de histórico) e
    // marca como ativo/padrão.
    if (oldVersion < 6) {
      db.execSQL(
        """
        CREATE TABLE IF NOT EXISTS vehicles (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'moto',
          tank_capacity_liters REAL NOT NULL DEFAULT 11.6,
          initial_km_per_liter REAL NOT NULL DEFAULT 31,
          reserve_threshold_liters REAL NOT NULL DEFAULT 1.5,
          consumption_override_km_per_liter REAL,
          calibration_window INTEGER NOT NULL DEFAULT 5,
          min_calibration_distance_km REAL NOT NULL DEFAULT 50,
          odometer_initial_meters REAL NOT NULL DEFAULT 0,
          is_default INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          deleted_at INTEGER,
          synced INTEGER NOT NULL DEFAULT 0
        )
        """.trimIndent()
      )

      listOf("trips", "refuels", "manual_distances", "tank_adjustments").forEach { table ->
        db.execSQL("ALTER TABLE $table ADD COLUMN vehicle_id TEXT")
      }

      val now = System.currentTimeMillis()
      val vehicleId = "v_default"

      fun getLegacySetting(key: String, fallback: String): String {
        db.rawQuery("SELECT value FROM settings WHERE key = ?", arrayOf(key)).use { c ->
          return if (c.moveToFirst() && c.getString(0) != null) c.getString(0) else fallback
        }
      }
      fun getLegacyDouble(key: String, fallback: Double): Double =
        getLegacySetting(key, fallback.toString()).toDoubleOrNull() ?: fallback
      fun getLegacyInt(key: String, fallback: Int): Int =
        getLegacySetting(key, fallback.toString()).toIntOrNull() ?: fallback

      val tank = getLegacyDouble("tankCapacityLiters", 11.6)
      val initial = getLegacyDouble("initialKmPerLiter", 31.0)
      val reserve = getLegacyDouble("reserveThresholdLiters", 1.5)
      val overrideRaw = getLegacySetting("consumptionOverrideKmPerLiter", "")
      val override = overrideRaw.toDoubleOrNull()
      val calibWindow = getLegacyInt("calibrationWindow", 5)
      val minDist = getLegacyDouble("minCalibrationDistanceKm", 50.0)

      val cv = ContentValues().apply {
        put("id", vehicleId)
        put("name", "Veículo 1")
        put("type", "moto")
        put("tank_capacity_liters", tank)
        put("initial_km_per_liter", initial)
        put("reserve_threshold_liters", reserve)
        if (override == null) putNull("consumption_override_km_per_liter") else put("consumption_override_km_per_liter", override)
        put("calibration_window", calibWindow)
        put("min_calibration_distance_km", minDist)
        put("odometer_initial_meters", 0.0)
        put("is_default", 1)
        put("updated_at", now)
        put("synced", 0)
      }
      db.insertWithOnConflict("vehicles", null, cv, SQLiteDatabase.CONFLICT_IGNORE)

      listOf("trips", "refuels", "manual_distances", "tank_adjustments").forEach { table ->
        db.execSQL("UPDATE $table SET vehicle_id = ? WHERE vehicle_id IS NULL", arrayOf(vehicleId))
      }

      val activeCv = ContentValues().apply {
        put("key", "activeVehicleId")
        put("value", vehicleId)
        put("updated_at", now)
        put("synced", 0)
      }
      db.insertWithOnConflict("settings", null, activeCv, SQLiteDatabase.CONFLICT_IGNORE)
    }
  }

  fun activeVehicleId(): String {
    val explicit = getSetting("activeVehicleId")
    if (!explicit.isNullOrBlank()) return explicit
    ensureDefaultVehicle()
    val fromDb = readableDatabase.rawQuery(
      "SELECT id FROM vehicles WHERE deleted_at IS NULL ORDER BY is_default DESC, updated_at DESC LIMIT 1",
      null
    ).use { c -> if (c.moveToFirst()) c.getString(0) else null }
    val resolved = fromDb ?: "v_default"
    setSetting("activeVehicleId", resolved)
    return resolved
  }

  fun ensureDefaultVehicle() {
    val exists = readableDatabase.rawQuery(
      "SELECT COUNT(*) FROM vehicles WHERE deleted_at IS NULL", null
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
    if (exists > 0) return
    val now = System.currentTimeMillis()
    val cv = ContentValues().apply {
      put("id", "v_default")
      put("name", "Veículo 1")
      put("type", "moto")
      put("tank_capacity_liters", getSetting("tankCapacityLiters")?.toDoubleOrNull() ?: 11.6)
      put("initial_km_per_liter", getSetting("initialKmPerLiter")?.toDoubleOrNull() ?: 31.0)
      put("reserve_threshold_liters", getSetting("reserveThresholdLiters")?.toDoubleOrNull() ?: 1.5)
      val ov = getSetting("consumptionOverrideKmPerLiter")?.toDoubleOrNull()
      if (ov == null) putNull("consumption_override_km_per_liter") else put("consumption_override_km_per_liter", ov)
      put("calibration_window", getSetting("calibrationWindow")?.toIntOrNull() ?: 5)
      put("min_calibration_distance_km", getSetting("minCalibrationDistanceKm")?.toDoubleOrNull() ?: 50.0)
      put("odometer_initial_meters", 0.0)
      put("is_default", 1)
      put("updated_at", now)
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict("vehicles", null, cv, SQLiteDatabase.CONFLICT_IGNORE)
  }

  fun createTrip(id: String, startedAt: Long, source: String, vehicleId: String? = null) {
    val vid = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    val cv = ContentValues().apply {
      put("id", id)
      put("vehicle_id", vid)
      put("started_at", startedAt)
      put("source", source)
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict(
      "trips", null, cv, SQLiteDatabase.CONFLICT_REPLACE
    )
  }

  fun addPoint(tripId: String, p: GeoPoint, distanceFromPrev: Double) {
    val cv = ContentValues().apply {
      put("trip_id", tripId)
      put("lat", p.latitude)
      put("lon", p.longitude)
      put("accuracy", if (p.accuracyMeters >= 0) p.accuracyMeters else null)
      put("speed", if (p.speedMps >= 0) p.speedMps else null)
      put("bearing", p.bearingDegrees)
      put("timestamp", p.timestampMillis)
      put("distance_from_prev", distanceFromPrev)
    }
    writableDatabase.insert("gps_points", null, cv)
  }

  fun updateTripProgress(
    tripId: String,
    distanceMeters: Double,
    accepted: Int,
    rejected: Int,
    estimatedMeters: Double,
    gapEvents: Int
  ) {
    val cv = ContentValues().apply {
      put("distance_meters", distanceMeters)
      put("accepted_points", accepted)
      put("rejected_points", rejected)
      put("estimated_meters", estimatedMeters)
      put("gap_events", gapEvents)
      put("updated_at", System.currentTimeMillis())
    }
    writableDatabase.update("trips", cv, "id = ?", arrayOf(tripId))
  }

  fun finishTrip(
    tripId: String,
    endedAt: Long,
    distanceMeters: Double,
    accepted: Int,
    rejected: Int,
    estimatedMeters: Double,
    gapEvents: Int
  ) {
    val cv = ContentValues().apply {
      put("ended_at", endedAt)
      put("distance_meters", distanceMeters)
      put("accepted_points", accepted)
      put("rejected_points", rejected)
      put("estimated_meters", estimatedMeters)
      put("gap_events", gapEvents)
      put("updated_at", System.currentTimeMillis())
    }
    writableDatabase.update("trips", cv, "id = ?", arrayOf(tripId))
  }

  /**
   * Se o processo morreu com um trecho aberto, ele fica com ended_at NULL.
   * Fechamos no start do proximo rastreamento para o historico nao ter trechos
   * "infinitos".
   */
  fun closeOrphanTrips(): Int {
    val cv = ContentValues().apply {
      put("ended_at", System.currentTimeMillis())
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    return writableDatabase.update(
      "trips", cv, "ended_at IS NULL AND deleted_at IS NULL", null
    )
  }

  fun listTrips(limit: Int, vehicleId: String? = null): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    readableDatabase.rawQuery(
      """
      SELECT id, started_at, ended_at, distance_meters, accepted_points,
             rejected_points, source, estimated_meters, gap_events
      FROM trips
      WHERE deleted_at IS NULL AND vehicle_id = ?
      ORDER BY started_at DESC
      LIMIT ?
      """.trimIndent(),
      arrayOf(id, limit.toString())
    ).use { c ->
      while (c.moveToNext()) {
        out.add(
          mapOf(
            "id" to c.getString(0),
            "startedAt" to c.getLong(1),
            "endedAt" to if (c.isNull(2)) null else c.getLong(2),
            "distanceMeters" to c.getDouble(3),
            "acceptedPoints" to c.getInt(4),
            "rejectedPoints" to c.getInt(5),
            "source" to c.getString(6),
            "estimatedMeters" to c.getDouble(7),
            "gapEvents" to c.getInt(8)
          )
        )
      }
    }
    return out
  }

  fun getTripPoints(tripId: String): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    readableDatabase.rawQuery(
      """
      SELECT lat, lon, timestamp, accuracy, speed
      FROM gps_points
      WHERE trip_id = ?
      ORDER BY timestamp ASC
      """.trimIndent(),
      arrayOf(tripId)
    ).use { c ->
      while (c.moveToNext()) {
        out.add(
          mapOf(
            "lat" to c.getDouble(0),
            "lon" to c.getDouble(1),
            "timestamp" to c.getLong(2),
            "accuracy" to if (c.isNull(3)) null else c.getDouble(3),
            "speed" to if (c.isNull(4)) null else c.getDouble(4)
          )
        )
      }
    }
    return out
  }

  /**
   * Odometro do app: distancia medida pelo GPS + distancias informadas a mao.
   * Filtrado por veículo (ativo por padrão).
   */
  fun odometerMeters(vehicleId: String? = null): Double {
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    val persisted = readableDatabase.rawQuery(
      "SELECT COALESCE(SUM(distance_meters), 0) FROM trips WHERE deleted_at IS NULL AND vehicle_id = ?",
      arrayOf(id)
    ).use { c ->
      if (c.moveToFirst()) c.getDouble(0) else 0.0
    }
    val runningForVehicle = TrackingState.isRunning && (TrackingState.vehicleId == null || TrackingState.vehicleId == id)
    val gpsMeters =
      if (runningForVehicle) {
        persisted + maxOf(0.0, TrackingState.distanceMeters - TrackingState.lastFlushedDistance)
      } else {
        persisted
      }
    val initial = getVehicleInitialOdometer(id)
    return initial + gpsMeters + manualDistanceMeters(id)
  }

  /** So o que o GPS mediu. Usado para mostrar as duas parcelas na UI. */
  fun gpsDistanceMeters(vehicleId: String? = null): Double {
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    val persisted = readableDatabase.rawQuery(
      "SELECT COALESCE(SUM(distance_meters), 0) FROM trips WHERE deleted_at IS NULL AND vehicle_id = ?",
      arrayOf(id)
    ).use { c ->
      if (c.moveToFirst()) c.getDouble(0) else 0.0
    }
    val runningForVehicle = TrackingState.isRunning && (TrackingState.vehicleId == null || TrackingState.vehicleId == id)
    if (!runningForVehicle) return persisted
    return persisted + maxOf(0.0, TrackingState.distanceMeters - TrackingState.lastFlushedDistance)
  }

  fun totalDistanceMeters(vehicleId: String? = null): Double = odometerMeters(vehicleId)

  private fun getVehicleInitialOdometer(vehicleId: String): Double {
    readableDatabase.rawQuery(
      "SELECT odometer_initial_meters FROM vehicles WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      arrayOf(vehicleId)
    ).use { c ->
      if (c.moveToFirst()) return c.getDouble(0)
    }
    return 0.0
  }

  fun getRefuel(id: String): Map<String, Any?>? {
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, liters, is_full, odometer_meters, total_cost
      FROM refuels WHERE id = ? AND deleted_at IS NULL
      """.trimIndent(),
      arrayOf(id)
    ).use { c ->
      if (!c.moveToFirst()) return null
      return mapOf(
        "id" to c.getString(0),
        "createdAt" to c.getLong(1),
        "liters" to c.getDouble(2),
        "isFull" to (c.getInt(3) == 1),
        "odometerMeters" to if (c.isNull(4)) null else c.getDouble(4),
        "totalCost" to if (c.isNull(5)) null else c.getDouble(5)
      )
    }
  }

  fun getAdjustment(id: String): Map<String, Any?>? {
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, liters_set, odometer_meters
      FROM tank_adjustments WHERE id = ? AND deleted_at IS NULL
      """.trimIndent(),
      arrayOf(id)
    ).use { c ->
      if (!c.moveToFirst()) return null
      return mapOf(
        "id" to c.getString(0),
        "createdAt" to c.getLong(1),
        "litersSet" to c.getDouble(2),
        "odometerMeters" to if (c.isNull(3)) null else c.getDouble(3)
      )
    }
  }

  /**
   * Registros que ainda nao subiram (Fase 4). Exclusoes pendentes contam: e
   * justamente elas que nao podem ser perdidas.
   */
  fun pendingSyncCount(): Int {
    var total = 0
    listOf("trips", "refuels", "tank_adjustments", "manual_distances").forEach { table ->
      readableDatabase.rawQuery("SELECT COUNT(*) FROM $table WHERE synced = 0", null).use { c ->
        if (c.moveToFirst()) total += c.getInt(0)
      }
    }
    return total
  }

  fun markTableSynced(table: String) {
    writableDatabase.execSQL("UPDATE $table SET synced = 1 WHERE synced = 0")
  }

  fun listVehicles(): List<Map<String, Any?>> {
    ensureDefaultVehicle()
    val out = mutableListOf<Map<String, Any?>>()
    readableDatabase.rawQuery(
      """
      SELECT id, name, type, tank_capacity_liters, initial_km_per_liter, reserve_threshold_liters,
             consumption_override_km_per_liter, calibration_window, min_calibration_distance_km,
             odometer_initial_meters, is_default
      FROM vehicles
      WHERE deleted_at IS NULL
      ORDER BY is_default DESC, updated_at DESC
      """.trimIndent(),
      null
    ).use { c ->
      while (c.moveToNext()) {
        out.add(vehicleRow(c))
      }
    }
    return out
  }

  fun getVehicle(id: String): Map<String, Any?>? {
    readableDatabase.rawQuery(
      """
      SELECT id, name, type, tank_capacity_liters, initial_km_per_liter, reserve_threshold_liters,
             consumption_override_km_per_liter, calibration_window, min_calibration_distance_km,
             odometer_initial_meters, is_default
      FROM vehicles WHERE id = ? AND deleted_at IS NULL LIMIT 1
      """.trimIndent(),
      arrayOf(id)
    ).use { c ->
      if (!c.moveToFirst()) return null
      return vehicleRow(c)
    }
  }

  fun getActiveVehicle(): Map<String, Any?>? {
    val id = activeVehicleId()
    return getVehicle(id) ?: listVehicles().firstOrNull()
  }

  fun setActiveVehicle(id: String) {
    val exists = getVehicle(id) ?: throw IllegalArgumentException("vehicle not found: $id")
    setSetting("activeVehicleId", exists["id"] as String)
  }

  fun createVehicle(
    id: String,
    name: String,
    type: String,
    tankCapacityLiters: Double,
    initialKmPerLiter: Double,
    reserveThresholdLiters: Double,
    consumptionOverrideKmPerLiter: Double?,
    calibrationWindow: Int,
    minCalibrationDistanceKm: Double,
    odometerInitialMeters: Double,
    isDefault: Boolean
  ): Map<String, Any?> {
    val now = System.currentTimeMillis()
    if (isDefault) clearDefaultVehicle()
    val cv = ContentValues().apply {
      put("id", id)
      put("name", name)
      put("type", type)
      put("tank_capacity_liters", tankCapacityLiters)
      put("initial_km_per_liter", initialKmPerLiter)
      put("reserve_threshold_liters", reserveThresholdLiters)
      if (consumptionOverrideKmPerLiter == null) putNull("consumption_override_km_per_liter") else put("consumption_override_km_per_liter", consumptionOverrideKmPerLiter)
      put("calibration_window", calibrationWindow)
      put("min_calibration_distance_km", minCalibrationDistanceKm)
      put("odometer_initial_meters", odometerInitialMeters)
      put("is_default", if (isDefault) 1 else 0)
      put("updated_at", now)
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict("vehicles", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    if (isDefault) setSetting("activeVehicleId", id)
    return getVehicle(id)!!
  }

  fun updateVehicle(
    id: String,
    name: String,
    type: String,
    tankCapacityLiters: Double,
    initialKmPerLiter: Double,
    reserveThresholdLiters: Double,
    consumptionOverrideKmPerLiter: Double?,
    calibrationWindow: Int,
    minCalibrationDistanceKm: Double,
    odometerInitialMeters: Double,
    isDefault: Boolean
  ): Map<String, Any?> {
    if (isDefault) clearDefaultVehicle()
    val cv = ContentValues().apply {
      put("name", name)
      put("type", type)
      put("tank_capacity_liters", tankCapacityLiters)
      put("initial_km_per_liter", initialKmPerLiter)
      put("reserve_threshold_liters", reserveThresholdLiters)
      if (consumptionOverrideKmPerLiter == null) putNull("consumption_override_km_per_liter") else put("consumption_override_km_per_liter", consumptionOverrideKmPerLiter)
      put("calibration_window", calibrationWindow)
      put("min_calibration_distance_km", minCalibrationDistanceKm)
      put("odometer_initial_meters", odometerInitialMeters)
      put("is_default", if (isDefault) 1 else 0)
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    writableDatabase.update("vehicles", cv, "id = ?", arrayOf(id))
    if (isDefault) setSetting("activeVehicleId", id)
    return getVehicle(id) ?: throw IllegalArgumentException("vehicle not found: $id")
  }

  fun deleteVehicle(id: String) {
    val active = activeVehicleId()
    val cv = ContentValues().apply {
      put("deleted_at", System.currentTimeMillis())
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    writableDatabase.update("vehicles", cv, "id = ?", arrayOf(id))
    if (active == id) {
      val next = listVehicles().firstOrNull()?.get("id") as? String
      if (next != null) setSetting("activeVehicleId", next)
    }
  }

  private fun clearDefaultVehicle() {
    val cv = ContentValues().apply {
      put("is_default", 0)
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    writableDatabase.update("vehicles", cv, "deleted_at IS NULL", null)
  }

  private fun vehicleRow(c: android.database.Cursor): Map<String, Any?> {
    return mapOf(
      "id" to c.getString(0),
      "name" to c.getString(1),
      "type" to c.getString(2),
      "tankCapacityLiters" to c.getDouble(3),
      "initialKmPerLiter" to c.getDouble(4),
      "reserveThresholdLiters" to c.getDouble(5),
      "consumptionOverrideKmPerLiter" to if (c.isNull(6)) null else c.getDouble(6),
      "calibrationWindow" to c.getInt(7),
      "minCalibrationDistanceKm" to c.getDouble(8),
      "odometerInitialMeters" to c.getDouble(9),
      "isDefault" to (c.getInt(10) == 1)
    )
  }

  fun getSetting(key: String): String? {
    readableDatabase.rawQuery(
      "SELECT value FROM settings WHERE key = ?", arrayOf(key)
    ).use { c ->
      return if (c.moveToFirst()) c.getString(0) else null
    }
  }

  fun pointsCount(): Int {
    readableDatabase.rawQuery("SELECT COUNT(*) FROM gps_points", null).use { c ->
      return if (c.moveToFirst()) c.getInt(0) else 0
    }
  }

  fun setSetting(key: String, value: String) {
    val cv = ContentValues().apply {
      put("key", key)
      put("value", value)
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict(
      "settings", null, cv, SQLiteDatabase.CONFLICT_REPLACE
    )
  }

  fun addRefuel(
    id: String,
    createdAt: Long,
    liters: Double,
    isFull: Boolean,
    odometerMeters: Double,
    totalCost: Double?,
    vehicleId: String? = null
  ) {
    val now = System.currentTimeMillis()
    val vid = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    val cv = ContentValues().apply {
      put("id", id)
      put("vehicle_id", vid)
      put("created_at", createdAt)
      put("liters", liters)
      put("is_full", if (isFull) 1 else 0)
      put("odometer_meters", odometerMeters)
      if (totalCost == null) putNull("total_cost") else put("total_cost", totalCost)
      put("updated_at", now)
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict("refuels", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
  }

  fun listRefuels(limit: Int, vehicleId: String? = null): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, liters, is_full, odometer_meters, total_cost, vehicle_id
      FROM refuels WHERE deleted_at IS NULL AND vehicle_id = ?
      ORDER BY created_at DESC LIMIT ?
      """.trimIndent(),
      arrayOf(id, limit.toString())
    ).use { c ->
      while (c.moveToNext()) {
        out.add(
          mapOf(
            "id" to c.getString(0),
            "createdAt" to c.getLong(1),
            "liters" to c.getDouble(2),
            "isFull" to (c.getInt(3) == 1),
            "odometerMeters" to if (c.isNull(4)) null else c.getDouble(4),
            "totalCost" to if (c.isNull(5)) null else c.getDouble(5),
            "vehicleId" to c.getString(6)
          )
        )
      }
    }
    return out
  }

  fun addManualDistance(
    id: String,
    createdAt: Long,
    meters: Double,
    odometerMeters: Double,
    vehicleId: String? = null
  ) {
    val now = System.currentTimeMillis()
    val vid = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    val cv = ContentValues().apply {
      put("id", id)
      put("vehicle_id", vid)
      put("created_at", createdAt)
      put("meters", meters)
      put("odometer_meters", odometerMeters)
      put("updated_at", now)
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict(
      "manual_distances", null, cv, SQLiteDatabase.CONFLICT_REPLACE
    )
  }

  fun listManualDistances(limit: Int, vehicleId: String? = null): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, meters, odometer_meters
      FROM manual_distances WHERE deleted_at IS NULL AND vehicle_id = ?
      ORDER BY created_at DESC LIMIT ?
      """.trimIndent(),
      arrayOf(id, limit.toString())
    ).use { c ->
      while (c.moveToNext()) {
        out.add(
          mapOf(
            "id" to c.getString(0),
            "createdAt" to c.getLong(1),
            "meters" to c.getDouble(2),
            "odometerMeters" to if (c.isNull(3)) null else c.getDouble(3)
          )
        )
      }
    }
    return out
  }

  fun getManualDistance(id: String): Map<String, Any?>? {
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, meters, odometer_meters
      FROM manual_distances WHERE id = ? AND deleted_at IS NULL
      """.trimIndent(),
      arrayOf(id)
    ).use { c ->
      if (!c.moveToFirst()) return null
      return mapOf(
        "id" to c.getString(0),
        "createdAt" to c.getLong(1),
        "meters" to c.getDouble(2),
        "odometerMeters" to if (c.isNull(3)) null else c.getDouble(3)
      )
    }
  }

  /** Correcao de uma entrada manual. Faz a distancia sumir do total. */
  fun updateManualDistance(id: String, meters: Double, odometerMeters: Double) {
    val cv = ContentValues().apply {
      put("meters", meters)
      put("odometer_meters", odometerMeters)
      put("updated_at", System.currentTimeMillis())
      put("synced", 0)
    }
    writableDatabase.update("manual_distances", cv, "id = ?", arrayOf(id))
  }

  fun manualDistanceMeters(vehicleId: String? = null): Double {
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    readableDatabase.rawQuery(
      "SELECT COALESCE(SUM(meters), 0) FROM manual_distances WHERE deleted_at IS NULL AND vehicle_id = ?",
      arrayOf(id)
    ).use { c ->
      return if (c.moveToFirst()) c.getDouble(0) else 0.0
    }
  }

  fun addAdjustment(
    id: String,
    createdAt: Long,
    litersSet: Double,
    odometerMeters: Double,
    vehicleId: String? = null
  ) {
    val now = System.currentTimeMillis()
    val vid = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    val cv = ContentValues().apply {
      put("id", id)
      put("vehicle_id", vid)
      put("created_at", createdAt)
      put("liters_set", litersSet)
      put("odometer_meters", odometerMeters)
      put("updated_at", now)
      put("synced", 0)
    }
    writableDatabase.insertWithOnConflict(
      "tank_adjustments", null, cv, SQLiteDatabase.CONFLICT_REPLACE
    )
  }

  fun listAdjustments(limit: Int, vehicleId: String? = null): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    val id = if (vehicleId.isNullOrBlank()) activeVehicleId() else vehicleId
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, liters_set, odometer_meters
      FROM tank_adjustments WHERE deleted_at IS NULL AND vehicle_id = ?
      ORDER BY created_at DESC LIMIT ?
      """.trimIndent(),
      arrayOf(id, limit.toString())
    ).use { c ->
      while (c.moveToNext()) {
        out.add(
          mapOf(
            "id" to c.getString(0),
            "createdAt" to c.getLong(1),
            "litersSet" to c.getDouble(2),
            "odometerMeters" to if (c.isNull(3)) null else c.getDouble(3)
          )
        )
      }
    }
    return out
  }

  /** Exclusao logica: a linha continua no banco para a Fase 4 propagar o DELETE. */
  fun softDelete(table: String, id: String): Int {
    val cv = ContentValues().apply {
      put("deleted_at", System.currentTimeMillis())
      put("updated_at", System.currentTimeMillis())
    }
    return writableDatabase.update(table, cv, "id = ?", arrayOf(id))
  }

  /** Reescreve um abastecimento (RF7: edicao de registros). */
  fun updateRefuel(
    id: String,
    liters: Double,
    isFull: Boolean,
    odometerMeters: Double,
    totalCost: Double?
  ) {
    val cv = ContentValues().apply {
      put("liters", liters)
      put("is_full", if (isFull) 1 else 0)
      put("odometer_meters", odometerMeters)
      if (totalCost == null) putNull("total_cost") else put("total_cost", totalCost)
      put("updated_at", System.currentTimeMillis())
      // Editar invalida o que ja tinha subido: o servidor precisa da versao nova.
      put("synced", 0)
    }
    writableDatabase.update("refuels", cv, "id = ?", arrayOf(id))
  }
}