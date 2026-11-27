package com.fieldconnect.tracking

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap

/** JS bridge: NativeModules.LocationTracker */
class LocationTrackerModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "LocationTracker"

  override fun getConstants(): Map<String, Any> =
    mapOf("manufacturer" to Build.MANUFACTURER.lowercase())

  @ReactMethod
  fun start(config: ReadableMap, promise: Promise) {
    try {
      val token = if (config.hasKey("token")) config.getString("token") else null
      if (token.isNullOrBlank()) {
        promise.resolve(false)
        return
      }
      if (!LocationTrackingService.hasLocationPermission(reactContext)) {
        promise.resolve(false)
        return
      }
      val url = if (config.hasKey("url")) config.getString("url") else null
      val interval = if (config.hasKey("intervalMs")) config.getDouble("intervalMs").toLong() else null
      TrackingStore.activate(reactContext, token, url, interval)
      LocationTrackingService.start(reactContext)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("TRACKING_START_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    try {
      TrackingStore.deactivate(reactContext)
      TrackingScheduler.cancelAll(reactContext)
      LocationTrackingService.stop(reactContext)
      // Send whatever is still queued.
      Thread { LocationUploader.flush(reactContext) }.start()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("TRACKING_STOP_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun isTracking(promise: Promise) {
    promise.resolve(TrackingStore.shouldTrack(reactContext))
  }

  @ReactMethod
  fun updateToken(token: String) {
    if (token.isNotBlank()) TrackingStore.updateToken(reactContext, token)
  }

  @ReactMethod
  fun isIgnoringBatteryOptimizations(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
      promise.resolve(true)
      return
    }
    val pm = reactContext.getSystemService(Context.POWER_SERVICE) as PowerManager
    promise.resolve(pm.isIgnoringBatteryOptimizations(reactContext.packageName))
  }

  @SuppressLint("BatteryLife")
  @ReactMethod
  fun requestIgnoreBatteryOptimizations(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
      promise.resolve(true)
      return
    }
    val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
      .setData(Uri.parse("package:${reactContext.packageName}"))
    val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
    promise.resolve(launch(direct) || launch(fallback))
  }

  /** Opens the OEM "Autostart" / background-launch screen where one exists. */
  @ReactMethod
  fun openAutoStartSettings(promise: Promise) {
    val candidates = listOf(
      ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
      ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
      ComponentName("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
      ComponentName("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"),
      ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
      ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
      ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
      ComponentName("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"),
      ComponentName("com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"),
    )
    for (component in candidates) {
      if (launch(Intent().setComponent(component))) {
        promise.resolve(true)
        return
      }
    }
    val appDetails = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
      .setData(Uri.parse("package:${reactContext.packageName}"))
    promise.resolve(launch(appDetails))
  }

  private fun launch(intent: Intent): Boolean =
    try {
      val activity = reactApplicationContext.currentActivity
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        reactContext.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    } catch (e: Exception) {
      false
    }
}
