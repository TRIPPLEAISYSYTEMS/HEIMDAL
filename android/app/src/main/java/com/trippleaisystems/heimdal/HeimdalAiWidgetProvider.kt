package com.trippleaisystems.heimdal

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/**
 * Dedicated Heimdal AI home-screen widget for one-tap Voice Commands,
 * Workspace/PC Instructions, Quick Logging, and full-screen Orb Mode.
 */
class HeimdalAiWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val state = WidgetDataStore.loadSnapshot(context)
        for (appWidgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_heimdal_ai)
            views.setTextViewText(
                R.id.tvAiWidgetSubtitle,
                "${state.pendingTaskCount} open · ${state.primaryFocusTitle}"
            )

            views.setOnClickPendingIntent(
                R.id.widgetAiRoot,
                deepLinkPendingIntent(context, 401, "heimdal://orb")
            )
            views.setOnClickPendingIntent(
                R.id.btnAiOrbBadge,
                deepLinkPendingIntent(context, 402, "heimdal://orb")
            )
            views.setOnClickPendingIntent(
                R.id.btnAiVoicePrompt,
                deepLinkPendingIntent(context, 403, "heimdal://orb-listen")
            )
            views.setOnClickPendingIntent(
                R.id.btnAiVoiceAction,
                deepLinkPendingIntent(context, 404, "heimdal://orb-listen")
            )
            views.setOnClickPendingIntent(
                R.id.btnAiInstructAction,
                deepLinkPendingIntent(context, 405, "heimdal://pc-command")
            )
            views.setOnClickPendingIntent(
                R.id.btnAiLogAction,
                deepLinkPendingIntent(context, 406, "heimdal://capture")
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }

    private fun deepLinkPendingIntent(
        context: Context,
        requestCode: Int,
        uriString: String
    ): PendingIntent {
        val intent = Intent(
            Intent.ACTION_VIEW,
            Uri.parse(uriString),
            context,
            MainActivity::class.java
        ).apply {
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
