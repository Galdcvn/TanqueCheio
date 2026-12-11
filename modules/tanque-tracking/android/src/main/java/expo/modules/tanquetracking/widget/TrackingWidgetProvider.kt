package expo.modules.tanquetracking.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.widget.RemoteViews
import expo.modules.tanquetracking.FuelSnapshot
import expo.modules.tanquetracking.R
import expo.modules.tanquetracking.TrackingState
import expo.modules.tanquetracking.TrackingStore
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

class TrackingWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (appWidgetId in appWidgetIds) {
      updateAppWidget(context, appWidgetManager, appWidgetId)
    }
  }

  companion object {
    fun updateAllWidgets(context: Context) {
      val appWidgetManager = AppWidgetManager.getInstance(context)
      val componentName = android.content.ComponentName(context, TrackingWidgetProvider::class.java)
      val appWidgetIds = appWidgetManager.getAppWidgetIds(componentName)
      for (appWidgetId in appWidgetIds) {
        updateAppWidget(context, appWidgetManager, appWidgetId)
      }
    }

    private fun createGaugeBitmap(liters: Double, capacity: Double, reserve: Double): Bitmap {
      val w = 400
      val h = 200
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
      canvas.drawCircle(cx, cy, 6f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#0b1120"); style = Paint.Style.FILL })

      return bmp
    }

    private fun updateAppWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int
    ) {
      val views = RemoteViews(context.packageName, R.layout.widget_tracking)

      var liters = 0.0
      var capacity = 11.6
      var reserve = 1.5
      var kmEst = 0.0

      try {
        val db = TrackingStore.get(context)
        val snapshot = FuelSnapshot.read(db)
        val odo = db.odometerMeters()
        liters = snapshot.litersRemaining(odo)
        capacity = snapshot.capacityLiters
        reserve = snapshot.reserveThresholdLiters
        kmEst = if (snapshot.consumptionKmPerLiter > 0) liters * snapshot.consumptionKmPerLiter else 0.0
      } catch (_: Exception) {}

      val fuelText = String.format("%.1f L (~%.0f km)", liters, kmEst).replace('.', ',')
      views.setTextViewText(R.id.widget_fuel, fuelText)
      val speedText = if (TrackingState.isRunning && TrackingState.currentSpeedMps >= 0) {
        String.format("%.0f km/h", TrackingState.currentSpeedMps * 3.6).replace('.', ',')
      } else {
        "— km/h"
      }
      views.setTextViewText(R.id.widget_speed, speedText)
      views.setImageViewBitmap(R.id.widget_gauge, createGaugeBitmap(liters, capacity, reserve))

      val isRunning = TrackingState.isRunning
      views.setTextViewText(R.id.widget_status, if (isRunning) "Gravando" else "Parado")
      views.setTextViewText(R.id.widget_btn_toggle, if (isRunning) "Parar" else "Iniciar")

      val toggleIntent = Intent(context, TrackingWidgetToggleReceiver::class.java)
      val togglePending = PendingIntent.getBroadcast(
        context, 0, toggleIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_btn_toggle, togglePending)

      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (launchIntent != null) {
        val launchPending = PendingIntent.getActivity(
          context, 2, launchIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_gauge, launchPending)
        views.setOnClickPendingIntent(R.id.widget_fuel, launchPending)
        views.setOnClickPendingIntent(R.id.widget_status, launchPending)
      }

      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}