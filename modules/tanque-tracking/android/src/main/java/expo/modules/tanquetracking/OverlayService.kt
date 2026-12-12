package expo.modules.tanquetracking

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.TextView
import androidx.core.app.NotificationCompat
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.cos
import kotlin.math.sin

private const val TAG = "OverlayService"
private const val OVERLAY_CHANNEL_ID = "overlay_channel"
private const val OVERLAY_NOTIFICATION_ID = 2001
private const val PREFS = "tanque_overlay_prefs"
private const val PREF_X = "overlay_x"
private const val PREF_Y = "overlay_y"
private const val PREF_MINIMIZED = "overlay_minimized"

class OverlayService : Service() {

  private var windowManager: WindowManager? = null
  private var overlayView: View? = null
  private var layoutParams: WindowManager.LayoutParams? = null
  private var minimized = false
  private val handler = Handler(Looper.getMainLooper())
  private val updateRunnable = object : Runnable {
    override fun run() {
      updateOverlayContent()
      handler.postDelayed(this, 2000)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    try {
      createNotificationChannel()
      val notification = buildNotification()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        startForeground(
          OVERLAY_NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        )
      } else {
        startForeground(OVERLAY_NOTIFICATION_ID, notification)
      }
      showOverlay()
      handler.post(updateRunnable)
    } catch (e: Exception) {
      Log.e(TAG, "Falha ao iniciar overlay", e)
      stopSelf()
    }
  }

  override fun onDestroy() {
    handler.removeCallbacks(updateRunnable)
    removeOverlay()
    super.onDestroy()
  }

  private fun prefs() = getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun loadPosition(): Pair<Int, Int> {
    val p = prefs()
    val density = resources.displayMetrics.density
    val defaultX = (12 * density).toInt()
    val defaultY = (120 * density).toInt()
    return Pair(p.getInt(PREF_X, defaultX), p.getInt(PREF_Y, defaultY))
  }

  private fun savePosition(x: Int, y: Int) {
    prefs().edit().putInt(PREF_X, x).putInt(PREF_Y, y).apply()
  }

  private fun loadMinimized(): Boolean = prefs().getBoolean(PREF_MINIMIZED, false)

  private fun saveMinimized(value: Boolean) {
    prefs().edit().putBoolean(PREF_MINIMIZED, value).apply()
  }

  private fun showOverlay() {
    windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    val inflater = getSystemService(LAYOUT_INFLATER_SERVICE) as LayoutInflater
    overlayView = inflater.inflate(R.layout.overlay_floating, null)

    val (startX, startY) = loadPosition()
    minimized = loadMinimized()

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      else
        @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
      PixelFormat.TRANSLUCENT
    )
    params.gravity = Gravity.TOP or Gravity.START
    params.x = startX
    params.y = startY
    layoutParams = params

    setupTouchHandling(params)
    setupActions()

    windowManager?.addView(overlayView, params)
    applyMinimizedState()
    updateOverlayContent()
  }

  private fun setupActions() {
    overlayView?.findViewById<Button>(R.id.overlay_btn_toggle)?.setOnClickListener {
      val action = if (TrackingState.isRunning) ACTION_STOP else ACTION_START
      val intent = Intent(this, TrackingService::class.java).setAction(action)
      startService(intent)
      // estado muda async; refresh rápido
      handler.postDelayed({ updateOverlayContent() }, 400)
      handler.postDelayed({ updateOverlayContent() }, 1200)
    }

    overlayView?.findViewById<Button>(R.id.overlay_btn_open)?.setOnClickListener {
      openApp()
    }

    overlayView?.findViewById<TextView>(R.id.overlay_btn_minimize)?.setOnClickListener {
      minimized = true
      saveMinimized(true)
      applyMinimizedState()
    }
  }

  private fun setupTouchHandling(params: WindowManager.LayoutParams) {
    val slopPx = (6 * resources.displayMetrics.density)
    overlayView?.setOnTouchListener(object : View.OnTouchListener {
      private var initialX = 0
      private var initialY = 0
      private var initialTouchX = 0f
      private var initialTouchY = 0f
      private var dragging = false

      override fun onTouch(v: View, event: MotionEvent): Boolean {
        when (event.action) {
          MotionEvent.ACTION_DOWN -> {
            initialX = params.x
            initialY = params.y
            initialTouchX = event.rawX
            initialTouchY = event.rawY
            dragging = false
            return true
          }
          MotionEvent.ACTION_MOVE -> {
            val dx = (event.rawX - initialTouchX).toInt()
            val dy = (event.rawY - initialTouchY).toInt()
            if (!dragging && (abs(dx) > slopPx || abs(dy) > slopPx)) {
              dragging = true
            }
            if (dragging) {
              params.x = initialX + dx
              params.y = initialY + dy
              windowManager?.updateViewLayout(overlayView, params)
            }
            return true
          }
          MotionEvent.ACTION_UP -> {
            if (dragging) {
              savePosition(params.x, params.y)
              return true
            }
            // Tap (no drag): dispatch to buttons or handle expand/open
            val handled = handleTap(event.rawX, event.rawY)
            if (!handled) v.performClick()
            return true
          }
        }
        return false
      }
    })
  }

  private fun handleTap(rawX: Float, rawY: Float): Boolean {
    val root = overlayView ?: return false

    if (minimized) {
      // Tap no bubble minimizado expande
      minimized = false
      saveMinimized(false)
      applyMinimizedState()
      updateOverlayContent()
      return true
    }

    // Verifica botões do modo expandido (touch foi consumido pelo root listener)
    val toggle = root.findViewById<Button>(R.id.overlay_btn_toggle)
    val open = root.findViewById<Button>(R.id.overlay_btn_open)
    val minimize = root.findViewById<TextView>(R.id.overlay_btn_minimize)

    if (isInside(rawX, rawY, toggle)) {
      toggle.performClick()
      return true
    }
    if (isInside(rawX, rawY, open)) {
      open.performClick()
      return true
    }
    if (isInside(rawX, rawY, minimize)) {
      minimize.performClick()
      return true
    }

    // Tap no corpo do card abre o app
    openApp()
    return true
  }

  private fun isInside(rawX: Float, rawY: Float, view: View?): Boolean {
    if (view == null || view.visibility != View.VISIBLE) return false
    val rect = Rect()
    view.getGlobalVisibleRect(rect)
    // pequena folga para toque
    val pad = (6 * resources.displayMetrics.density).toInt()
    rect.inset(-pad, -pad)
    return rect.contains(rawX.toInt(), rawY.toInt())
  }

  private fun applyMinimizedState() {
    overlayView?.findViewById<View>(R.id.overlay_expanded)?.visibility =
      if (minimized) View.GONE else View.VISIBLE
    overlayView?.findViewById<View>(R.id.overlay_minimized)?.visibility =
      if (minimized) View.VISIBLE else View.GONE
  }

  private fun openApp() {
    try {
      // Deep link para a aba de rastreio; scheme configurado em app.json (tanquecheio).
      val uri = android.net.Uri.parse("tanquecheio:///rastrear")
      val intent = Intent(Intent.ACTION_VIEW, uri).apply {
        setPackage(packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
      startActivity(intent)
    } catch (e: Exception) {
      Log.w(TAG, "Falha ao abrir app pelo overlay (deep link), tentando launcher", e)
      try {
        val fallback = packageManager.getLaunchIntentForPackage(packageName)?.apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        if (fallback != null) startActivity(fallback)
      } catch (e2: Exception) {
        Log.w(TAG, "Falha ao abrir app pelo overlay", e2)
      }
    }
  }

  private fun removeOverlay() {
    overlayView?.let {
      try {
        windowManager?.removeView(it)
      } catch (_: Exception) {}
    }
    overlayView = null
    windowManager = null
  }

  private fun createGaugeBitmap(liters: Double, capacity: Double, reserve: Double): Bitmap {
    val w = 440
    val h = 220
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    canvas.drawColor(Color.TRANSPARENT)

    val fraction = if (capacity > 0) (liters / capacity).coerceIn(0.0, 1.0) else 0.0
    val isReserve = liters <= reserve
    val isEmpty = liters <= 0.1

    val cx = w / 2f
    val cy = h * 0.85f
    val radius = min(w / 2f, cy) - 30f
    val stroke = 28f

    val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      color = Color.parseColor("#334155")
      strokeCap = Paint.Cap.ROUND
    }
    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      strokeCap = Paint.Cap.ROUND
      color = when {
        isEmpty -> Color.parseColor("#ef4444")
        isReserve -> Color.parseColor("#f59e0b")
        else -> Color.parseColor("#22c55e")
      }
    }
    val needlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 6f
      strokeCap = Paint.Cap.ROUND
      color = fillPaint.color
    }
    val centerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = fillPaint.color
    }

    val rect = RectF(cx - radius, cy - radius, cx + radius, cy + radius)
    canvas.drawArc(rect, 180f, 180f, false, trackPaint)
    val sweep = (fraction * 180.0).toFloat()
    if (sweep > 0f) {
      canvas.drawArc(rect, 180f, sweep, false, fillPaint)
    }
    val angleDeg = (180.0 - fraction * 180.0)
    val angleRad = Math.toRadians(angleDeg)
    val innerR = radius * 0.2f
    val outerR = radius - stroke / 2f - 4f
    val x1 = cx + (innerR * cos(angleRad)).toFloat()
    val y1 = cy - (innerR * sin(angleRad)).toFloat()
    val x2 = cx + (outerR * cos(angleRad)).toFloat()
    val y2 = cy - (outerR * sin(angleRad)).toFloat()
    canvas.drawLine(x1, y1, x2, y2, needlePaint)
    canvas.drawCircle(cx, cy, 14f, centerPaint)
    canvas.drawCircle(cx, cy, 6f, Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#0b1120")
      style = Paint.Style.FILL
    })

    return bmp
  }

  private fun updateOverlayContent() {
    val root = overlayView ?: return

    var liters = 0.0
    var capacity = 11.6
    var reserve = 1.5
    var kmEst = 0.0
    val fuelText = try {
      val db = TrackingStore.get(this)
      val snapshot = FuelSnapshot.read(db)
      val odo = db.odometerMeters()
      liters = snapshot.litersRemaining(odo)
      capacity = snapshot.capacityLiters
      reserve = snapshot.reserveThresholdLiters
      kmEst = if (snapshot.consumptionKmPerLiter > 0) liters * snapshot.consumptionKmPerLiter else 0.0
      String.format("~%.1f L  (~%.0f km)", liters, kmEst).replace('.', ',')
    } catch (_: Exception) {
      "-- L"
    }
    val fuelShort = try {
      String.format("%.1f L", liters).replace('.', ',')
    } catch (_: Exception) {
      "-- L"
    }

    val speedKmh = if (TrackingState.isRunning && TrackingState.currentSpeedMps >= 0) {
      TrackingState.currentSpeedMps * 3.6
    } else {
      null
    }
    val speedText = if (speedKmh != null) {
      String.format("%.0f km/h", speedKmh).replace('.', ',')
    } else {
      "0 km/h"
    }

    val distanceKm = TrackingState.distanceMeters / 1000.0
    val tripText = String.format("Trecho: %.2f km", distanceKm).replace('.', ',')
    val isRunning = TrackingState.isRunning

    root.findViewById<TextView>(R.id.overlay_fuel)?.text = fuelText
    root.findViewById<TextView>(R.id.overlay_speed)?.text = speedText
    root.findViewById<TextView>(R.id.overlay_trip)?.text = tripText
    root.findViewById<TextView>(R.id.overlay_status)?.apply {
      text = if (isRunning) "GRAVANDO" else "PARADO"
      setTextColor(if (isRunning) 0xFF4ADE80.toInt() else 0xFF9CA3AF.toInt())
    }

    root.findViewById<ImageView>(R.id.overlay_gauge_fuel)
      ?.setImageBitmap(GaugeBitmaps.createFuelGaugeBitmap(liters, capacity, reserve))
    root.findViewById<ImageView>(R.id.overlay_gauge_speed)
      ?.setImageBitmap(GaugeBitmaps.createSpeedGaugeBitmap(speedKmh, 160))
    root.findViewById<Button>(R.id.overlay_btn_toggle)?.text =
      if (isRunning) "Parar" else "Iniciar"

    // bolha minimizada: 1 métrica (velocidade, mais útil em navegação)
    root.findViewById<TextView>(R.id.overlay_mini_speed)?.text = speedText
  }

  private fun buildNotification(): Notification {
    return NotificationCompat.Builder(this, OVERLAY_CHANNEL_ID)
      .setContentTitle("TanqueCheio")
      .setContentText("Overlay ativo sobre outros apps")
      .setSmallIcon(android.R.drawable.ic_menu_compass)
      .setOngoing(true)
      .build()
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        OVERLAY_CHANNEL_ID,
        "Overlay",
        NotificationManager.IMPORTANCE_LOW
      )
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.createNotificationChannel(channel)
    }
  }
}