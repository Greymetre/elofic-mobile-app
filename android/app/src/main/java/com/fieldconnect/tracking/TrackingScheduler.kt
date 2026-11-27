package com.fieldconnect.tracking

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock

/**
 * Alarms that bring the tracking service back if the system or an OEM battery
 * manager kills it: a quick restart right after it dies, plus a periodic
 * watchdog while tracking is active.
 */
object TrackingScheduler {
  const val ACTION_RESTART = "com.fieldconnect.tracking.RESTART"
  private const val WATCHDOG_MS = 15 * 60 * 1000L
  private const val REQ_WATCHDOG = 7311
  private const val REQ_RESTART = 7312

  private fun pendingIntent(context: Context, requestCode: Int): PendingIntent {
    val intent = Intent(context, TrackingRestartReceiver::class.java).setAction(ACTION_RESTART)
    var flags = PendingIntent.FLAG_UPDATE_CURRENT
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getBroadcast(context, requestCode, intent, flags)
  }

  private fun set(context: Context, requestCode: Int, delayMs: Long) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val triggerAt = SystemClock.elapsedRealtime() + delayMs
    val pi = pendingIntent(context, requestCode)
    // Inexact but allowed in Doze; exact alarms need extra Play-restricted permissions.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      alarmManager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi)
    } else {
      alarmManager.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi)
    }
  }

  fun scheduleWatchdog(context: Context) = set(context, REQ_WATCHDOG, WATCHDOG_MS)

  fun scheduleRestart(context: Context, delayMs: Long = 5_000L) = set(context, REQ_RESTART, delayMs)

  fun cancelAll(context: Context) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    alarmManager.cancel(pendingIntent(context, REQ_WATCHDOG))
    alarmManager.cancel(pendingIntent(context, REQ_RESTART))
  }
}
