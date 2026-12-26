package com.trippleaisystems.heimdal

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.res.Resources
import android.graphics.Path
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject

/**
 * Optional user-enabled Accessibility Service allowing a paired Heimdal PC to send
 * taps, swipes, text entry, and Back/Home/Recents navigation while mirroring.
 */
class HeimdalRemoteAccessibilityService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // No background event scraping — strictly executes explicit user remote inputs
    }

    override fun onInterrupt() {
        // No queued actions to clear
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    fun executeRemoteInput(rawJson: String): Boolean {
        return try {
            val obj = JSONObject(rawJson)
            val kind = obj.optString("kind", "").lowercase()
            val dm = Resources.getSystem().displayMetrics
            val w = maxOf(1f, dm.widthPixels.toFloat())
            val h = maxOf(1f, dm.heightPixels.toFloat())

            when (kind) {
                "click" -> {
                    val x = obj.optDouble("x", 0.5).coerceIn(0.0, 1.0).toFloat() * w
                    val y = obj.optDouble("y", 0.5).coerceIn(0.0, 1.0).toFloat() * h
                    dispatchTap(x, y, 55L)
                }
                "dblclick" -> {
                    val x = obj.optDouble("x", 0.5).coerceIn(0.0, 1.0).toFloat() * w
                    val y = obj.optDouble("y", 0.5).coerceIn(0.0, 1.0).toFloat() * h
                    dispatchTap(x, y, 45L)
                    dispatchTap(x, y, 45L)
                }
                "rightclick" -> {
                    val x = obj.optDouble("x", 0.5).coerceIn(0.0, 1.0).toFloat() * w
                    val y = obj.optDouble("y", 0.5).coerceIn(0.0, 1.0).toFloat() * h
                    dispatchTap(x, y, 560L)
                }
                "swipe" -> {
                    val x1 = obj.optDouble("x", 0.5).coerceIn(0.0, 1.0).toFloat() * w
                    val y1 = obj.optDouble("y", 0.5).coerceIn(0.0, 1.0).toFloat() * h
                    val x2 = obj.optDouble("x2", 0.5).coerceIn(0.0, 1.0).toFloat() * w
                    val y2 = obj.optDouble("y2", 0.5).coerceIn(0.0, 1.0).toFloat() * h
                    val duration = obj.optLong("durationMs", 280L).coerceIn(80L, 1200L)
                    dispatchSwipe(x1, y1, x2, y2, duration)
                }
                "scroll" -> {
                    val x = obj.optDouble("x", 0.5).coerceIn(0.1, 0.9).toFloat() * w
                    val y = obj.optDouble("y", 0.5).coerceIn(0.2, 0.8).toFloat() * h
                    val deltaY = obj.optDouble("deltaY", 0.0)
                    val endY = (y + (if (deltaY > 0) -0.25f else 0.25f) * h).coerceIn(0.05f * h, 0.95f * h)
                    dispatchSwipe(x, y, x, endY, 220L)
                }
                "nav" -> {
                    when (obj.optString("action", "").lowercase()) {
                        "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
                        "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
                        "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
                        else -> false
                    }
                }
                "text" -> {
                    val text = obj.optString("text", "").take(300)
                    if (text.isEmpty()) return false
                    val focused = rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                        ?: return false
                    val args = Bundle().apply {
                        putCharSequence(
                            AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                            text
                        )
                    }
                    focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
                }
                else -> false
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun dispatchTap(x: Float, y: Float, durationMs: Long): Boolean {
        val path = Path().apply { moveTo(x, y) }
        val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    private fun dispatchSwipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long): Boolean {
        val path = Path().apply {
            moveTo(x1, y1)
            lineTo(x2, y2)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    companion object {
        @Volatile
        private var instance: HeimdalRemoteAccessibilityService? = null

        fun isEnabled(): Boolean = instance != null

        fun dispatchInput(rawJson: String): Boolean {
            return instance?.executeRemoteInput(rawJson) ?: false
        }
    }
}
