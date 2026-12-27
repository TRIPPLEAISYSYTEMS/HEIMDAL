package com.trippleaisystems.heimdal

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat

class HeimdalNativeBridge(
    private val context: Context,
    private val onOpenExternal: (String) -> Unit,
    private val onStartScreenMirror: (String) -> Boolean = { false },
    private val onStopScreenMirror: () -> Unit = {}
) {
    @JavascriptInterface
    fun syncWidgetData(jsonPayload: String) {
        if (jsonPayload.isBlank()) return
        WidgetDataStore.saveSnapshot(context.applicationContext, jsonPayload)
    }

    @JavascriptInterface
    fun vibrate(pattern: String) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                mgr.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val effect = when (pattern) {
                    "success" -> VibrationEffect.createWaveform(longArrayOf(0, 18, 30, 22), -1)
                    "warning" -> VibrationEffect.createWaveform(longArrayOf(0, 40, 25, 40), -1)
                    "medium" -> VibrationEffect.createOneShot(28, VibrationEffect.DEFAULT_AMPLITUDE)
                    else -> VibrationEffect.createOneShot(14, VibrationEffect.DEFAULT_AMPLITUDE)
                }
                vibrator.vibrate(effect)
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(18)
            }
        } catch (_: Exception) {
            // Ignore devices without vibrator hardware
        }
    }

    @JavascriptInterface
    fun showNotification(title: String, body: String, route: String?) {
        try {
            val channelId = "heimdal_general"
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(channelId) == null) {
                val channel = NotificationChannel(
                    channelId,
                    "Heimdal Updates",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply {
                    description = "General notifications and quick reminders from Heimdal."
                }
                manager.createNotificationChannel(channel)
            }

            val targetUri = Uri.parse("heimdal://${route?.trim().orEmpty().ifEmpty { "command-center" }}")
            val launchIntent = Intent(Intent.ACTION_VIEW, targetUri, context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                title.hashCode(),
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_heimdal)
                .setContentTitle(title.take(100))
                .setContentText(body.take(280))
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .build()

            manager.notify((title + body).hashCode(), notification)
        } catch (_: Exception) {
            // Ignore when notification permission has not been granted
        }
    }

    @JavascriptInterface
    fun scheduleAlarm(id: String, title: String, triggerAtEpochMs: Double) {
        val triggerMs = triggerAtEpochMs.toLong()
        if (triggerMs <= System.currentTimeMillis()) return
        try {
            HeimdalAlarmReceiver.ensureChannel(context)
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, HeimdalAlarmReceiver::class.java).apply {
                putExtra(HeimdalAlarmReceiver.EXTRA_ID, id)
                putExtra(HeimdalAlarmReceiver.EXTRA_TITLE, title.take(120))
            }
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                id.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pendingIntent)
            } else {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pendingIntent)
            }
        } catch (_: Exception) {
            // Graceful fallback when exact alarm privilege is denied
        }
    }

    @JavascriptInterface
    fun cancelAlarm(id: String) {
        try {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, HeimdalAlarmReceiver::class.java)
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                id.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            alarmManager.cancel(pendingIntent)
        } catch (_: Exception) {
            // Ignore cancel errors
        }
    }

    @JavascriptInterface
    fun openExternalUrl(url: String) {
        if (url.startsWith("https://") || url.startsWith("http://")) {
            onOpenExternal(url)
        }
    }

    @JavascriptInterface
    fun startScreenMirror(quality: String?): Boolean {
        return try {
            onStartScreenMirror(quality?.trim().orEmpty().ifEmpty { "balanced" })
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun stopScreenMirror() {
        try {
            onStopScreenMirror()
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun isScreenMirroring(): Boolean = ScreenMirrorService.isMirroringActive

    @JavascriptInterface
    fun injectRemoteInput(jsonPayload: String): Boolean {
        if (jsonPayload.isBlank()) return false
        return HeimdalRemoteAccessibilityService.dispatchInput(jsonPayload)
    }

    @JavascriptInterface
    fun isRemoteAccessibilityEnabled(): Boolean = HeimdalRemoteAccessibilityService.isEnabled()

    @JavascriptInterface
    fun openAccessibilitySettings() {
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            context.startActivity(intent)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun getAuthItem(key: String?): String? {
        val safeKey = key?.trim().orEmpty()
        if (safeKey.isEmpty()) return null
        return AuthVaultStore.getItem(context, safeKey)
    }

    @JavascriptInterface
    fun setAuthItem(key: String?, value: String?): Boolean {
        val safeKey = key?.trim().orEmpty()
        if (safeKey.isEmpty() || value == null) return false
        return AuthVaultStore.setItem(context, safeKey, value)
    }

    @JavascriptInterface
    fun removeAuthItem(key: String?): Boolean {
        val safeKey = key?.trim().orEmpty()
        if (safeKey.isEmpty()) return false
        return AuthVaultStore.removeItem(context, safeKey)
    }

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun getPlatform(): String = "android-apk"
}
