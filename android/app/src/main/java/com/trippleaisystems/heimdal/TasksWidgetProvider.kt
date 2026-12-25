package com.trippleaisystems.heimdal

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews

class TasksWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val state = WidgetDataStore.loadSnapshot(context)
        val rowIds = listOf(
            R.id.taskRow0 to R.id.taskText0,
            R.id.taskRow1 to R.id.taskText1,
            R.id.taskRow2 to R.id.taskText2,
            R.id.taskRow3 to R.id.taskText3,
            R.id.taskRow4 to R.id.taskText4
        )
        val badgeIds = listOf(
            R.id.taskBadge0,
            R.id.taskBadge1,
            R.id.taskBadge2,
            R.id.taskBadge3,
            R.id.taskBadge4
        )

        for (appWidgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_tasks)
            views.setTextViewText(
                R.id.tvTasksSummary,
                "${state.completedTaskCount}/${state.totalTaskCount} done · ${state.pendingTaskCount} open"
            )
            views.setOnClickPendingIntent(R.id.tvTasksHeader, deepLinkPendingIntent(context, 300, "heimdal://tasks"))
            views.setOnClickPendingIntent(R.id.btnTasksAdd, deepLinkPendingIntent(context, 301, "heimdal://capture"))

            if (state.topTasks.isEmpty()) {
                views.setViewVisibility(R.id.tvTasksEmpty, View.VISIBLE)
                rowIds.forEach { (rowId, _) -> views.setViewVisibility(rowId, View.GONE) }
            } else {
                views.setViewVisibility(R.id.tvTasksEmpty, View.GONE)
                for (i in rowIds.indices) {
                    val (rowId, textId) = rowIds[i]
                    val badgeId = badgeIds[i]
                    if (i < state.topTasks.size) {
                        val task = state.topTasks[i]
                        views.setViewVisibility(rowId, View.VISIBLE)
                        val prefix = if (task.completed) "✓ " else "○ "
                        views.setTextViewText(textId, "$prefix${task.title}")
                        views.setTextViewText(badgeId, task.duration.ifEmpty { task.tag })
                        val encodedId = Uri.encode(task.id)
                        views.setOnClickPendingIntent(
                            rowId,
                            deepLinkPendingIntent(context, 310 + i, "heimdal://toggle-task?id=$encodedId")
                        )
                    } else {
                        views.setViewVisibility(rowId, View.GONE)
                    }
                }
            }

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
