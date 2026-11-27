package com.fieldconnect.tracking

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Uploads queued points to the live location API. Call off the main thread. */
object LocationUploader {
  private const val TAG = "LocationTracking"
  private val lock = Any()

  enum class Result { OK, EMPTY, UNAUTHORIZED, FAILED }

  fun flush(context: Context): Result = synchronized(lock) {
    val token = TrackingStore.token(context)
    if (token.isNullOrBlank()) return Result.UNAUTHORIZED

    val queue = TrackingStore.snapshotQueue(context)
    if (queue.length() == 0) return Result.EMPTY

    var connection: HttpURLConnection? = null
    try {
      connection = (URL(TrackingStore.url(context)).openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 20_000
        readTimeout = 30_000
        doOutput = true
        setRequestProperty("Authorization", "Bearer $token")
        setRequestProperty("Accept", "application/json")
        setRequestProperty("Content-Type", "application/json")
      }
      val body = JSONObject().put("locations", queue).toString()
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }

      val code = connection.responseCode
      return when {
        code in 200..299 -> {
          TrackingStore.dropFromQueue(context, queue.length())
          Result.OK
        }
        code == 401 -> Result.UNAUTHORIZED
        else -> {
          Log.w(TAG, "Upload failed with HTTP $code")
          Result.FAILED
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "Upload failed: ${e.message}")
      return Result.FAILED
    } finally {
      connection?.disconnect()
    }
  }
}
