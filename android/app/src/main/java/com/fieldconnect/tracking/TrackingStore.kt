package com.fieldconnect.tracking

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Persistent state for punch-in location tracking. Lives in SharedPreferences
 * so the service can resume after the app is killed, the device reboots or the
 * app is updated, without the React Native side running.
 */
object TrackingStore {
  private const val PREFS = "fieldkonnect_location_tracking"
  private const val KEY_ACTIVE = "active"
  private const val KEY_TOKEN = "token"
  private const val KEY_URL = "url"
  private const val KEY_INTERVAL = "interval_ms"
  private const val KEY_DAY = "tracking_day"
  private const val KEY_QUEUE = "queue"
  private const val KEY_LAST_QUEUED = "last_queued_at"
  private const val MAX_QUEUE = 500

  const val DEFAULT_URL = "https://elofic.fieldkonnect.io/api/updateLiveLocation"
  const val DEFAULT_INTERVAL_MS = 5 * 60 * 1000L

  private val lock = Any()

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun istFormat(pattern: String) =
    SimpleDateFormat(pattern, Locale.US).apply { timeZone = TimeZone.getTimeZone("Asia/Kolkata") }

  fun today(): String = istFormat("yyyy-MM-dd").format(Date())

  fun apiTime(millis: Long): String = istFormat("yyyy-MM-dd HH:mm:ss").format(Date(millis))

  fun activate(context: Context, token: String, url: String?, intervalMs: Long?) {
    prefs(context).edit()
      .putBoolean(KEY_ACTIVE, true)
      .putString(KEY_TOKEN, token)
      .putString(KEY_URL, if (url.isNullOrBlank()) DEFAULT_URL else url)
      .putLong(KEY_INTERVAL, intervalMs?.takeIf { it >= 60_000L } ?: DEFAULT_INTERVAL_MS)
      .putString(KEY_DAY, today())
      .apply()
  }

  fun deactivate(context: Context) {
    prefs(context).edit().putBoolean(KEY_ACTIVE, false).remove(KEY_LAST_QUEUED).apply()
  }

  /** Active and still the same (IST) day as the punch-in. */
  fun shouldTrack(context: Context): Boolean {
    val p = prefs(context)
    if (!p.getBoolean(KEY_ACTIVE, false)) return false
    if (p.getString(KEY_TOKEN, null).isNullOrBlank()) return false
    if (p.getString(KEY_DAY, null) != today()) {
      // Day rolled over without a punch-out: stop tracking.
      deactivate(context)
      return false
    }
    return true
  }

  fun token(context: Context): String? = prefs(context).getString(KEY_TOKEN, null)
  fun url(context: Context): String = prefs(context).getString(KEY_URL, null) ?: DEFAULT_URL
  fun intervalMs(context: Context): Long = prefs(context).getLong(KEY_INTERVAL, DEFAULT_INTERVAL_MS)

  fun updateToken(context: Context, token: String) {
    prefs(context).edit().putString(KEY_TOKEN, token).apply()
  }

  /**
   * Queues a point if at least one interval has passed since the previous one.
   * Returns true when a point was added.
   */
  fun enqueueIfDue(context: Context, latitude: Double, longitude: Double, timeMillis: Long): Boolean =
    synchronized(lock) {
      val p = prefs(context)
      val last = p.getLong(KEY_LAST_QUEUED, 0L)
      // Small tolerance so a 5 min interval doesn't drift to 6 min.
      if (last != 0L && timeMillis - last < intervalMs(context) - 30_000L) return false

      val queue = readQueue(p)
      queue.put(JSONObject().apply {
        put("latitude", latitude.toString())
        put("longitude", longitude.toString())
        put("time", apiTime(timeMillis))
      })
      while (queue.length() > MAX_QUEUE) queue.remove(0)
      p.edit().putString(KEY_QUEUE, queue.toString()).putLong(KEY_LAST_QUEUED, timeMillis).apply()
      true
    }

  fun snapshotQueue(context: Context): JSONArray = synchronized(lock) { readQueue(prefs(context)) }

  /** Removes the first [count] items (the ones that were just uploaded). */
  fun dropFromQueue(context: Context, count: Int) = synchronized(lock) {
    val p = prefs(context)
    val queue = readQueue(p)
    val remaining = JSONArray()
    for (i in count until queue.length()) remaining.put(queue.get(i))
    p.edit().putString(KEY_QUEUE, remaining.toString()).apply()
  }

  private fun readQueue(p: SharedPreferences): JSONArray =
    try {
      JSONArray(p.getString(KEY_QUEUE, "[]"))
    } catch (e: Exception) {
      JSONArray()
    }
}
