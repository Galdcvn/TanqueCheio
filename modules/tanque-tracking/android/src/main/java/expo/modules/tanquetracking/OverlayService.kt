package expo.modules.tanquetracking

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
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

private const val OVERLAY_CHANNEL_ID = "overlay_channel"
private const val OVERLAY_NOTIFICATION_ID = 2001

class OverlayService : Service() {

  private var windowManager: WindowManager? = null
  private var overlayView: View? = null
  private val handler = Handler(Looper.getMainLooper())
  private val updateRunnable = object : Runnable {
    override fun run() {
      updateOverlayContent()
      handler.postDelayed(this, 3000)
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
      Log.e("OverlayService", "Falha ao iniciar overlay", e)
      stopSelf()
    }
  }

  override fun onDestroy() {
    handler.removeCallbacks(updateRunnable)
    removeOverlay()
    super.onDestroy()
  }

  private fun showOverlay() {
    windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    val inflater = getSystemService(LAYOUT_INFLATER_SERVICE) as LayoutInflater
    overlayView = inflater.inflate(R.layout.overlay_floating, null)

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      else
        @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
      PixelFormat.TRANSLUCENT
    )
    params.gravity = Gravity.TOP or Gravity.START
    params.x = 100
    params.y = 200

    overlayView?.setOnTouchListener(object : View.OnTouchListener {
      private var initialX = 0
      private var initialY = 0
      private var initialTouchX = 0f
      private var initialTouchY = 0f
      override fun onTouch(v: View?, event: MotionEvent): Boolean {
        when (event.action) {
          MotionEvent.ACTION_DOWN -> {
            initialX = params.x
            initialY = params.y
            initialTouchX = event.rawX
            initialTouchY = event.rawY
            return true
          }
          MotionEvent.ACTION_MOVE -> {
            params.x = initialX + (event.rawX - initialTouchX).toInt()
            params.y = initialY + (event.rawY - initialTouchY).toInt()
            windowManager?.updateViewLayout(overlayView, params)
            return true
          }
        }
        return false
      }
    })

    overlayView?.findViewById<Button>(R.id.overlay_btn_toggle)?.setOnClickListener {
      val action = if (TrackingState.isRunning) ACTION_STOP else ACTION_START
      val intent = Intent(this, TrackingService::class.java).setAction(action)
      startService(intent)
    }

    windowManager?.addView(overlayView, params)
    updateOverlayContent()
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

  private fun updateOverlayContent() {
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
      String.format("⛽ %.1f L (~%.0f km)", liters, kmEst).replace('.', ',')
    } catch (_: Exception) {
      "⛽ --"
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
    overlayView?.findViewById<TextView>(R.id.overlay_fuel)?.text = fuelText
    overlayView?.findViewById<TextView>(R.id.overlay_speed)?.text = speedText
    overlayView?.findViewById<ImageView>(R.id.overlay_gauge_fuel)
      ?.setImageBitmap(GaugeBitmaps.createFuelGaugeBitmap(liters, capacity, reserve))
    overlayView?.findViewById<ImageView>(R.id.overlay_gauge_speed)
      ?.setImageBitmap(GaugeBitmaps.createSpeedGaugeBitmap(speedKmh, 160))
    overlayView?.findViewById<Button>(R.id.overlay_btn_toggle)?.text =
      if (TrackingState.isRunning) "Parar" else "Iniciar"
  }

  private fun buildNotification(): Notification {
    return NotificationCompat.Builder(this, OVERLAY_CHANNEL_ID)
      .setContentTitle("TanqueCheio Moto")
      .setContentText("Overlay ativo")
      .setSmallIcon(android.R.drawable.ic_dialog_info)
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
