package com.trippleaisystems.heimdal

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.Base64
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Foreground MediaProjection service capturing the Android screen for Heimdal Remote Desktop.
 * Always displays a persistent notification with an instant Stop action button.
 */
class ScreenMirrorService : Service() {

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var captureThread: HandlerThread? = null
    private var captureHandler: Handler? = null

    private var targetFps = 6
    private var maxWidth = 960
    private var jpegQuality = 65
    private var lastFrameMs = 0L
    private val stopping = AtomicBoolean(false)

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopMirroring("stopped_by_user")
            stopSelf()
            return START_NOT_STICKY
        }

        val resultCode = intent?.getIntExtra(EXTRA_RESULT_CODE, -1) ?: -1
        val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent?.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent?.getParcelableExtra(EXTRA_RESULT_DATA)
        }

        applyQualityPreset(intent?.getStringExtra(EXTRA_QUALITY))

        if (resultData == null || resultCode == -1) {
            notifyState("denied", "Screen capture permission was not granted.")
            stopSelf()
            return START_NOT_STICKY
        }

        startForegroundMirrorNotification()

        try {
            val mgr = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val projection = mgr.getMediaProjection(resultCode, resultData)
            if (projection == null) {
                notifyState("denied", "MediaProjection unavailable.")
                stopSelf()
                return START_NOT_STICKY
            }
            mediaProjection = projection
            projection.registerCallback(object : MediaProjection.Callback() {
                override fun onStop() {
                    stopMirroring("projection_stopped")
                    stopSelf()
                }
            }, null)

            startVirtualDisplay(projection)
            isMirroringActive = true
            notifyState("active", null)
        } catch (ex: Exception) {
            notifyState("denied", ex.message ?: "Unable to start screen capture.")
            stopMirroring("error")
            stopSelf()
        }

        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopMirroring("service_destroyed")
        super.onDestroy()
    }

    private fun applyQualityPreset(raw: String?) {
        when (raw?.lowercase()) {
            "eco" -> {
                maxWidth = 720
                targetFps = 4
                jpegQuality = 52
            }
            "sharp" -> {
                maxWidth = 1280
                targetFps = 9
                jpegQuality = 76
            }
            else -> {
                maxWidth = 960
                targetFps = 7
                jpegQuality = 65
            }
        }
    }

    private fun startForegroundMirrorNotification() {
        val channelId = "heimdal_remote_mirror"
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mgr.getNotificationChannel(channelId) == null) {
            val channel = NotificationChannel(
                channelId,
                "Heimdal Remote Desktop",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active indicator while sharing your screen with a paired PC."
            }
            mgr.createNotificationChannel(channel)
        }

        val stopIntent = Intent(this, ScreenMirrorService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            9001,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPending = PendingIntent.getActivity(
            this,
            9002,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification: Notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_stat_heimdal)
            .setContentTitle("Heimdal is sharing your screen")
            .setContentText("Tap Stop to end Remote Desktop immediately.")
            .setOngoing(true)
            .setContentIntent(openPending)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stopPending)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    @Suppress("DEPRECATION")
    private fun startVirtualDisplay(projection: MediaProjection) {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val metrics = DisplayMetrics()
        wm.defaultDisplay.getRealMetrics(metrics)
        val rawW = maxOf(1, metrics.widthPixels)
        val rawH = maxOf(1, metrics.heightPixels)
        val scale = minOf(1.0f, maxWidth.toFloat() / rawW.toFloat())
        val captureW = maxOf(320, (rawW * scale).toInt() and 0x7FFFFFFE)
        val captureH = maxOf(320, (rawH * scale).toInt() and 0x7FFFFFFE)
        val density = metrics.densityDpi

        val thread = HandlerThread("HeimdalScreenCapture")
        thread.start()
        captureThread = thread
        val handler = Handler(thread.looper)
        captureHandler = handler

        val reader = ImageReader.newInstance(captureW, captureH, PixelFormat.RGBA_8888, 2)
        imageReader = reader
        reader.setOnImageAvailableListener({ imgReader ->
            if (stopping.get()) return@setOnImageAvailableListener
            val image = try {
                imgReader.acquireLatestImage()
            } catch (_: Exception) {
                null
            } ?: return@setOnImageAvailableListener

            try {
                val now = System.currentTimeMillis()
                val minIntervalMs = (1000L / maxOf(1, targetFps))
                if (now - lastFrameMs < minIntervalMs) {
                    return@setOnImageAvailableListener
                }
                lastFrameMs = now

                val plane = image.planes[0]
                val buffer = plane.buffer
                val pixelStride = plane.pixelStride
                val rowStride = plane.rowStride
                val rowPadding = rowStride - pixelStride * image.width
                val bitmapWidth = image.width + rowPadding / pixelStride
                val fullBmp = Bitmap.createBitmap(bitmapWidth, image.height, Bitmap.Config.ARGB_8888)
                fullBmp.copyPixelsFromBuffer(buffer)
                val cropped = if (bitmapWidth > image.width) {
                    Bitmap.createBitmap(fullBmp, 0, 0, image.width, image.height).also {
                        fullBmp.recycle()
                    }
                } else {
                    fullBmp
                }

                val out = ByteArrayOutputStream()
                cropped.compress(Bitmap.CompressFormat.JPEG, jpegQuality, out)
                cropped.recycle()
                val bytes = out.toByteArray()
                if (bytes.size <= 350_000) {
                    val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    onFrameCallback?.invoke("data:image/jpeg;base64,$b64")
                }
            } catch (_: Exception) {
                // Skip malformed frame cleanly
            } finally {
                image.close()
            }
        }, handler)

        virtualDisplay = projection.createVirtualDisplay(
            "HeimdalRemoteDisplay",
            captureW,
            captureH,
            density,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            reader.surface,
            null,
            handler
        )
    }

    private fun stopMirroring(reason: String) {
        if (!stopping.compareAndSet(false, true)) return
        isMirroringActive = false
        try {
            virtualDisplay?.release()
        } catch (_: Exception) {
        }
        try {
            imageReader?.close()
        } catch (_: Exception) {
        }
        try {
            mediaProjection?.stop()
        } catch (_: Exception) {
        }
        try {
            captureThread?.quitSafely()
        } catch (_: Exception) {
        }
        virtualDisplay = null
        imageReader = null
        mediaProjection = null
        captureThread = null
        captureHandler = null
        notifyState("stopped", reason)
    }

    private fun notifyState(state: String, reason: String?) {
        onStateCallback?.invoke(state, reason)
    }

    companion object {
        const val ACTION_START = "com.trippleaisystems.heimdal.ACTION_START_MIRROR"
        const val ACTION_STOP = "com.trippleaisystems.heimdal.ACTION_STOP_MIRROR"
        const val EXTRA_RESULT_CODE = "result_code"
        const val EXTRA_RESULT_DATA = "result_data"
        const val EXTRA_QUALITY = "quality"
        private const val NOTIFICATION_ID = 4411

        @Volatile
        var isMirroringActive: Boolean = false
            private set

        @Volatile
        var onFrameCallback: ((String) -> Unit)? = null

        @Volatile
        var onStateCallback: ((String, String?) -> Unit)? = null
    }
}
