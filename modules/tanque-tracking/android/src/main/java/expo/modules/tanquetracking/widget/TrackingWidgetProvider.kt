package expo.modules.tanquetracking.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import expo.modules.tanquetracking.FuelSnapshot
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

      // Fuel status
      try {
        val db = TrackingStore.get(context)
        val snapshot = FuelSnapshot.read(db)
        val odo = db.odometerMeters()
        val liters = snapshot.litersRemaining(odo)
        val kmEst = if (snapshot.consumptionKmPerLiter > 0) liters * snapshot.consumptionKmPerLiter else 0.0
        val fuelText = String.format("Combustível: %.1f L (~%.0f km)", liters, kmEst).replace('.', ',')
        views.setTextViewText(R.id.widget_fuel, fuelText)
      } catch (e: Exception) {
        views.setTextViewText(R.id.widget_fuel, "Combustível: --")
      }

      // Status
      val isRunning = TrackingState.isRunning
      views.setTextViewText(R.id.widget_status, if (isRunning) "Gravando" else "Parado")
      views.setTextViewText(R.id.widget_btn_toggle, if (isRunning) "Parar" else "Iniciar")

      // Toggle intent
      val toggleIntent = Intent(context, TrackingWidgetToggleReceiver::class.java)
      val togglePending = PendingIntent.getBroadcast(
        context, 0, toggleIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_btn_toggle, togglePending)

      // Open app intents (just launch app)
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (launchIntent != null) {
        val launchPending = PendingIntent.getActivity(
          context, 1, launchIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_btn_manual, launchPending)
        views.setOnClickPendingIntent(R.id.widget_btn_calib, launchPending)
      }

      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
