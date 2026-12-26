package com.trippleaisystems.heimdal

import android.content.Context
import android.content.Intent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import org.json.JSONArray
import org.json.JSONObject

data class WidgetTaskItem(
    val id: String,
    val title: String,
    val tag: String,
    val duration: String,
    val completed: Boolean
)

data class HeimdalWidgetState(
    val primaryFocusTitle: String = "Launch Heimdal",
    val primaryFocusCategory: String = "Venture",
    val focusLockActive: Boolean = false,
    val pendingTaskCount: Int = 0,
    val completedTaskCount: Int = 0,
    val totalTaskCount: Int = 0,
    val streakDays: Int = 0,
    val academicsStreakDays: Int = 0,
    val trophyPoints: Int = 0,
    val topTasks: List<WidgetTaskItem> = emptyList(),
    val updatedAtLabel: String = "Live sync"
)

object WidgetDataStore {
    private const val PREFS_NAME = "heimdal_widget_prefs"
    private const val KEY_SNAPSHOT_JSON = "snapshot_json"
    private const val MAX_JSON_BYTES = 32_768
    const val ACTION_WIDGET_REFRESH = "com.trippleaisystems.heimdal.ACTION_WIDGET_REFRESH"

    fun saveSnapshot(context: Context, rawJson: String): Boolean {
        if (rawJson.length > MAX_JSON_BYTES) return false
        return try {
            // Validate JSON before saving
            JSONObject(rawJson)
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_SNAPSHOT_JSON, rawJson)
                .apply()
            refreshAllWidgets(context)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun loadSnapshot(context: Context): HeimdalWidgetState {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_SNAPSHOT_JSON, null) ?: return HeimdalWidgetState()

        return try {
            val obj = JSONObject(raw)
            val tasksArr = obj.optJSONArray("topTasks") ?: JSONArray()
            val tasks = mutableListOf<WidgetTaskItem>()
            for (i in 0 until minOf(tasksArr.length(), 5)) {
                val item = tasksArr.optJSONObject(i) ?: continue
                tasks.add(
                    WidgetTaskItem(
                        id = item.optString("id", "task_$i"),
                        title = item.optString("title", "Untitled task").take(80),
                        tag = item.optString("tag", "Focus").take(24),
                        duration = item.optString("duration", "").take(16),
                        completed = item.optBoolean("completed", false)
                    )
                )
            }
            val updatedIso = obj.optString("updatedAtIso", "")
            val updatedLabel = if (updatedIso.length >= 16) {
                "Synced ${updatedIso.substring(11, 16)} UTC"
            } else {
                "Synced"
            }
            HeimdalWidgetState(
                primaryFocusTitle = obj.optString("primaryFocusTitle", "Set Primary Focus").take(64),
                primaryFocusCategory = obj.optString("primaryFocusCategory", "Task").take(20),
                focusLockActive = obj.optBoolean("focusLockActive", false),
                pendingTaskCount = obj.optInt("pendingTaskCount", 0).coerceAtLeast(0),
                completedTaskCount = obj.optInt("completedTaskCount", 0).coerceAtLeast(0),
                totalTaskCount = obj.optInt("totalTaskCount", 0).coerceAtLeast(0),
                streakDays = obj.optInt("streakDays", 0).coerceAtLeast(0),
                academicsStreakDays = obj.optInt("academicsStreakDays", 0).coerceAtLeast(0),
                trophyPoints = obj.optInt("trophyPoints", 0).coerceAtLeast(0),
                topTasks = tasks,
                updatedAtLabel = updatedLabel
            )
        } catch (_: Exception) {
            HeimdalWidgetState()
        }
    }

    fun refreshAllWidgets(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val providers = listOf(
            FocusWidgetProvider::class.java,
            QuickActionsWidgetProvider::class.java,
            TasksWidgetProvider::class.java,
            HeimdalAiWidgetProvider::class.java
        )
        for (provider in providers) {
            val component = ComponentName(context, provider)
            val ids = manager.getAppWidgetIds(component)
            if (ids.isNotEmpty()) {
                val intent = Intent(context, provider).apply {
                    action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                    putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
                }
                context.sendBroadcast(intent)
            }
        }
    }
}
