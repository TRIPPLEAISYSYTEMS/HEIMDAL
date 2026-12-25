package com.trippleaisystems.heimdal

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat

class HeimdalAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val title = intent.getStringExtra(EXTRA_TITLE) ?: "Heimdal Alarm"
        val alarmId = intent.getStringExtra(EXTRA_ID) ?: System.currentTimeMillis().toString()
        val channelId = ensureChannel(context)

        val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse("heimdal://productivity"), context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            alarmId.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_stat_heimdal)
            .setContentTitle(title)
            .setContentText("Tap to open Heimdal Productivity & Alarms")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(alarmId.hashCode(), notification)
    }

    companion object {
        const val CHANNEL_ID = "heimdal_alarms"
        const val EXTRA_ID = "alarm_id"
        const val EXTRA_TITLE = "alarm_title"

        fun ensureChannel(context: Context): String {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                    val channel = NotificationChannel(
                        CHANNEL_ID,
                        "Heimdal Alarms & Focus Alerts",
                        NotificationManager.IMPORTANCE_HIGH
                    ).apply {
                        description = "Scheduled focus alarms and reminders from Heimdal."
                        enableVibration(true)
                    }
                    manager.createNotificationChannel(channel)
                }
            }
            return CHANNEL_ID
        }
    }
}
