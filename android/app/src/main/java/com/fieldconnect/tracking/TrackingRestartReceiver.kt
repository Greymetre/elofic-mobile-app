package com.fieldconnect.tracking

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Restarts tracking after a reboot, an app update, or a watchdog / restart
 * alarm, if the user is still punched in today.
 */
class TrackingRestartReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (!TrackingStore.shouldTrack(context)) {
      TrackingScheduler.cancelAll(context)
      return
    }
    LocationTrackingService.start(context)
  }
}
