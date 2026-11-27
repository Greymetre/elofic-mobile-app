package com.fieldconnect.tracking

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.fieldconnect.R
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Native foreground service that records the user's location after punch-in.
 *
 * It does not depend on the React Native JS runtime, so it keeps working when
 * the app is in the background or swiped away. If it is killed anyway it is
 * brought back by START_STICKY, the restart/watchdog alarms and the boot
 * receiver, for as long as TrackingStore says the user is punched in today.
 */
class LocationTrackingService : Service() {

  companion object {
    private const val TAG = "LocationTracking"
    private const val CHANNEL_ID = "fieldkonnect_location_tracking"
    private const val NOTIFICATION_ID = 7301
    private const val LOCATION_INTERVAL_MS = 60_000L

    @Volatile
    var isRunning = false
      private set

    fun hasLocationPermission(context: Context): Boolean {
      val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
      val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
      return fine == PackageManager.PERMISSION_GRANTED || coarse == PackageManager.PERMISSION_GRANTED
    }

    fun start(context: Context) {
      if (!hasLocationPermission(context)) return
      try {
        ContextCompat.startForegroundService(context, Intent(context, LocationTrackingService::class.java))
      } catch (e: Exception) {
        // Android 12+ may refuse a background start (e.g. battery optimization
        // still on). The watchdog alarm will try again.
        Log.w(TAG, "Unable to start service: ${e.message}")
        TrackingScheduler.scheduleWatchdog(context)
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, LocationTrackingService::class.java))
    }
  }

  private lateinit var fusedClient: FusedLocationProviderClient
  private lateinit var workerThread: HandlerThread
  private lateinit var handler: Handler
  private val uploadExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private var updatesRequested = false

  private val locationCallback = object : LocationCallback() {
    override fun onLocationResult(result: LocationResult) {
      result.lastLocation?.let { handleLocation(it) }
    }
  }

  // Fallback for when the fused provider goes quiet (e.g. user stationary):
  // ask for a fresh fix once per interval and retry pending uploads.
  private val tick = object : Runnable {
    override fun run() {
      if (!TrackingStore.shouldTrack(this@LocationTrackingService)) {
        stopTracking()
        return
      }
      requestSingleFix()
      flushAsync()
      handler.postDelayed(this, TrackingStore.intervalMs(this@LocationTrackingService))
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    fusedClient = LocationServices.getFusedLocationProviderClient(this)
    workerThread = HandlerThread("LocationTrackingWorker").apply { start() }
    handler = Handler(workerThread.looper)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (!TrackingStore.shouldTrack(this) || !hasLocationPermission(this)) {
      stopTracking()
      return START_NOT_STICKY
    }

    try {
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
      } else 0
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, buildNotification(), type)
      } else {
        startForeground(NOTIFICATION_ID, buildNotification())
      }
    } catch (e: Exception) {
      Log.w(TAG, "startForeground failed: ${e.message}")
      TrackingScheduler.scheduleWatchdog(this)
      stopSelf()
      return START_NOT_STICKY
    }

    isRunning = true
    requestUpdates()
    handler.removeCallbacks(tick)
    handler.post(tick)
    TrackingScheduler.scheduleWatchdog(this)
    return START_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    super.onTaskRemoved(rootIntent)
    // App swiped from recents. The service normally keeps running; this alarm
    // is a safety net for OEMs that kill the process with the task.
    if (TrackingStore.shouldTrack(this)) TrackingScheduler.scheduleRestart(this)
  }

  override fun onDestroy() {
    isRunning = false
    handler.removeCallbacks(tick)
    if (updatesRequested) {
      fusedClient.removeLocationUpdates(locationCallback)
      updatesRequested = false
    }
    workerThread.quitSafely()
    uploadExecutor.shutdown()
    if (TrackingStore.shouldTrack(this)) {
      // Killed while still punched in: come back.
      TrackingScheduler.scheduleRestart(this)
    }
    super.onDestroy()
  }

  private fun stopTracking() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  private fun requestUpdates() {
    if (updatesRequested) return
    val request = LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, LOCATION_INTERVAL_MS)
      .setMinUpdateIntervalMillis(30_000L)
      .setWaitForAccurateLocation(false)
      .build()
    try {
      fusedClient.requestLocationUpdates(request, locationCallback, workerThread.looper)
      updatesRequested = true
    } catch (e: SecurityException) {
      Log.w(TAG, "Location permission missing: ${e.message}")
      stopTracking()
    }
  }

  private fun requestSingleFix() {
    try {
      fusedClient.getCurrentLocation(Priority.PRIORITY_BALANCED_POWER_ACCURACY, null)
        .addOnSuccessListener { location -> location?.let { handler.post { handleLocation(it) } } }
    } catch (e: SecurityException) {
      Log.w(TAG, "Location permission missing: ${e.message}")
    }
  }

  private fun isMock(location: Location): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      location.isMock
    } else {
      @Suppress("DEPRECATION")
      location.isFromMockProvider
    }

  private fun handleLocation(location: Location) {
    if (!TrackingStore.shouldTrack(this)) {
      stopTracking()
      return
    }
    if (isMock(location)) {
      Log.w(TAG, "Ignoring mock location")
      return
    }
    if (TrackingStore.enqueueIfDue(this, location.latitude, location.longitude, System.currentTimeMillis())) {
      flushAsync()
    }
  }

  private fun flushAsync() {
    if (uploadExecutor.isShutdown) return
    uploadExecutor.execute {
      if (LocationUploader.flush(this) == LocationUploader.Result.UNAUTHORIZED) {
        // Token revoked / user logged out elsewhere: stop until next login + punch-in.
        Log.w(TAG, "Token rejected, stopping tracking")
        TrackingStore.deactivate(this)
        TrackingScheduler.cancelAll(this)
        handler.post { stopTracking() }
      }
    }
  }

  private fun buildNotification(): Notification {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Location tracking", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shown while your location is tracked after punch-in."
          setShowBadge(false)
        }
      )
    }

    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    var flags = PendingIntent.FLAG_UPDATE_CURRENT
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
    val contentIntent = launchIntent?.let { PendingIntent.getActivity(this, 0, it, flags) }

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("FieldKonnect location tracking")
      .setContentText("Location tracking is active while you are punched in.")
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentIntent(contentIntent)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .build()
  }
}
