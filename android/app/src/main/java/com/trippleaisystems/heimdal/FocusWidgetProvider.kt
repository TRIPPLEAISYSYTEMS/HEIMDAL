package com.trippleaisystems.heimdal

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class FocusWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val state = WidgetDataStore.loadSnapshot(context)
        for (appWidgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_focus)
            views.setTextViewText(R.id.tvWidgetFocusCategory, state.primaryFocusCategory.uppercase())
            views.setTextViewText(R.id.tvWidgetFocusTitle, state.primaryFocusTitle)
            views.setTextViewText(
                R.id.tvWidgetFocusBadge,
                if (state.focusLockActive) "LOCKED" else "STANDBY"
            )
            views.setInt(
                R.id.tvWidgetFocusBadge,
                "setBackgroundResource",
                if (state.focusLockActive) R.drawable.widget_badge_amber else R.drawable.widget_badge_cyan
            )
            views.setTextViewText(R.id.tvWidgetStreakValue, "${state.streakDays}d")
            views.setTextViewText(R.id.tvWidgetTasksValue, "${state.pendingTaskCount}")
            views.setTextViewText(R.id.tvWidgetTrophyValue, "${state.trophyPoints}")
            views.setTextViewText(R.id.tvWidgetUpdated, state.updatedAtLabel)

            views.setOnClickPendingIntent(R.id.widgetFocusRoot, deepLinkPendingIntent(context, 101, "heimdal://command-center"))
            views.setOnClickPendingIntent(R.id.btnWidgetToggleFocus, deepLinkPendingIntent(context, 102, "heimdal://focus"))
            views.setOnClickPendingIntent(R.id.btnWidgetCapture, deepLinkPendingIntent(context, 103, "heimdal://capture"))
            views.setOnClickPendingIntent(R.id.btnWidgetAi, deepLinkPendingIntent(context, 104, "heimdal://intelligence"))

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }

    private fun deepLinkPendingIntent(context: Context, requestCode: Int, uriString: String): PendingIntent {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uriString), context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
