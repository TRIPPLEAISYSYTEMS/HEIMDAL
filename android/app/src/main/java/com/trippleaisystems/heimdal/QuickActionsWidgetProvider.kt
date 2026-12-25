package com.trippleaisystems.heimdal

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class QuickActionsWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_quick_actions)
            views.setOnClickPendingIntent(R.id.btnQuickHome, deepLinkPendingIntent(context, 201, "heimdal://command-center"))
            views.setOnClickPendingIntent(R.id.btnQuickCapture, deepLinkPendingIntent(context, 202, "heimdal://capture"))
            views.setOnClickPendingIntent(R.id.btnQuickAi, deepLinkPendingIntent(context, 203, "heimdal://intelligence"))
            views.setOnClickPendingIntent(R.id.btnQuickTasks, deepLinkPendingIntent(context, 204, "heimdal://tasks"))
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
