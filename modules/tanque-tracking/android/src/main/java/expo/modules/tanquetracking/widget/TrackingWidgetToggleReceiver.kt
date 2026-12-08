package expo.modules.tanquetracking.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.tanquetracking.ACTION_START
import expo.modules.tanquetracking.ACTION_STOP
import expo.modules.tanquetracking.TrackingState

class TrackingWidgetToggleReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = if (TrackingState.isRunning) ACTION_STOP else ACTION_START
    val serviceIntent = Intent(context, expo.modules.tanquetracking.TrackingService::class.java)
      .setAction(action)
    ContextCompat.startForegroundService(context, serviceIntent)
  }
}
