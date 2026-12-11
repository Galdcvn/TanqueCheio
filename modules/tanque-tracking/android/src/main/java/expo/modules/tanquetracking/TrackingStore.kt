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
  const val DB_VERSION = 5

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
      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY NOT NULL,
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
  }

  fun createTrip(id: String, startedAt: Long, source: String) {
    val cv = ContentValues().apply {
      put("id", id)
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

  fun listTrips(limit: Int): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    readableDatabase.rawQuery(
      """
      SELECT id, started_at, ended_at, distance_meters, accepted_points,
             rejected_points, source, estimated_meters, gap_events
      FROM trips
      WHERE deleted_at IS NULL
      ORDER BY started_at DESC
      LIMIT ?
      """.trimIndent(),
      arrayOf(limit.toString())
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
   *
   * O servico grava o agregado do trecho a cada 5 pontos aceitos. Entre um flush
   * e outro, `distance_meters` no banco fica atrasado. Somar direto os dois
   * contaria a parcela ja persistida duas vezes, entao subtraimos o que ja foi
   * gravado.
   *
   * As entradas manuais entram SOMADAS, nunca como substituto do GPS: se fossem
   * um novo zero, todo o historico de combustivel anterior seria invalidado.
   */
  fun odometerMeters(): Double {
    val persisted = readableDatabase.rawQuery(
      "SELECT COALESCE(SUM(distance_meters), 0) FROM trips WHERE deleted_at IS NULL",
      null
    ).use { c ->
      if (c.moveToFirst()) c.getDouble(0) else 0.0
    }
    val gpsMeters =
      if (TrackingState.isRunning) {
        persisted + maxOf(0.0, TrackingState.distanceMeters - TrackingState.lastFlushedDistance)
      } else {
        persisted
      }
    return gpsMeters + manualDistanceMeters()
  }

  /** So o que o GPS mediu. Usado para mostrar as duas parcelas na UI. */
  fun gpsDistanceMeters(): Double {
    val persisted = readableDatabase.rawQuery(
      "SELECT COALESCE(SUM(distance_meters), 0) FROM trips WHERE deleted_at IS NULL",
      null
    ).use { c ->
      if (c.moveToFirst()) c.getDouble(0) else 0.0
    }
    if (!TrackingState.isRunning) return persisted
    return persisted + maxOf(0.0, TrackingState.distanceMeters - TrackingState.lastFlushedDistance)
  }

  fun totalDistanceMeters(): Double = odometerMeters()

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
    totalCost: Double?
  ) {
    val now = System.currentTimeMillis()
    val cv = ContentValues().apply {
      put("id", id)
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

  fun listRefuels(limit: Int): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, liters, is_full, odometer_meters, total_cost
      FROM refuels WHERE deleted_at IS NULL
      ORDER BY created_at DESC LIMIT ?
      """.trimIndent(),
      arrayOf(limit.toString())
    ).use { c ->
      while (c.moveToNext()) {
        out.add(
          mapOf(
            "id" to c.getString(0),
            "createdAt" to c.getLong(1),
            "liters" to c.getDouble(2),
            "isFull" to (c.getInt(3) == 1),
            "odometerMeters" to if (c.isNull(4)) null else c.getDouble(4),
            "totalCost" to if (c.isNull(5)) null else c.getDouble(5)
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
    odometerMeters: Double
  ) {
    val now = System.currentTimeMillis()
    val cv = ContentValues().apply {
      put("id", id)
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

  fun listManualDistances(limit: Int): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, meters, odometer_meters
      FROM manual_distances WHERE deleted_at IS NULL
      ORDER BY created_at DESC LIMIT ?
      """.trimIndent(),
      arrayOf(limit.toString())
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

  fun manualDistanceMeters(): Double {
    readableDatabase.rawQuery(
      "SELECT COALESCE(SUM(meters), 0) FROM manual_distances WHERE deleted_at IS NULL",
      null
    ).use { c ->
      return if (c.moveToFirst()) c.getDouble(0) else 0.0
    }
  }

  fun addAdjustment(
    id: String,
    createdAt: Long,
    litersSet: Double,
    odometerMeters: Double
  ) {
    val now = System.currentTimeMillis()
    val cv = ContentValues().apply {
      put("id", id)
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

  fun listAdjustments(limit: Int): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    readableDatabase.rawQuery(
      """
      SELECT id, created_at, liters_set, odometer_meters
      FROM tank_adjustments WHERE deleted_at IS NULL
      ORDER BY created_at DESC LIMIT ?
      """.trimIndent(),
      arrayOf(limit.toString())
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