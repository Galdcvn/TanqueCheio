package expo.modules.tanquetracking.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import expo.modules.tanquetracking.FuelSnapshot
import expo.modules.tanquetracking.GaugeBitmaps
import expo.modules.tanquetracking.R
import expo.modules.tanquetracking.TrackingState
import expo.modules.tanquetracking.TrackingStore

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
      views.setTextViewText(R.id.widget_speed, speedText)
      views.setImageViewBitmap(R.id.widget_gauge, GaugeBitmaps.createFuelGaugeBitmap(liters, capacity, reserve))
      views.setImageViewBitmap(R.id.widget_speed_gauge, GaugeBitmaps.createSpeedGaugeBitmap(speedKmh, 160))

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
        views.setOnClickPendingIntent(R.id.widget_speed_gauge, launchPending)
        views.setOnClickPendingIntent(R.id.widget_fuel, launchPending)
        views.setOnClickPendingIntent(R.id.widget_speed, launchPending)
        views.setOnClickPendingIntent(R.id.widget_status, launchPending)
      }

      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}