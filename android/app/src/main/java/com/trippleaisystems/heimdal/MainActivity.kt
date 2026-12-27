package com.trippleaisystems.heimdal

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.projection.MediaProjectionManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.View
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var progressBar: ProgressBar

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingDeepLinkJson: String? = null
    private var isShowingOfflinePage = false
    private var pageLoadedOnce = false

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = fileUploadCallback ?: return@registerForActivityResult
            val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            callback.onReceiveValue(uris)
            fileUploadCallback = null
        }

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { /* Handled cleanly */ }

    private var pendingMirrorQuality: String = "balanced"

    private val mediaProjectionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == Activity.RESULT_OK && result.data != null) {
                val svcIntent = Intent(this, ScreenMirrorService::class.java).apply {
                    action = ScreenMirrorService.ACTION_START
                    putExtra(ScreenMirrorService.EXTRA_RESULT_CODE, result.resultCode)
                    putExtra(ScreenMirrorService.EXTRA_RESULT_DATA, result.data)
                    putExtra(ScreenMirrorService.EXTRA_QUALITY, pendingMirrorQuality)
                }
                ContextCompat.startForegroundService(this, svcIntent)
                notifyMirrorStateToWeb("starting", null)
            } else {
                notifyMirrorStateToWeb("denied", "Screen capture permission cancelled.")
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor("#050914")
        window.navigationBarColor = Color.parseColor("#050914")
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        setContentView(R.layout.activity_main)

        val rootContainer = findViewById<View>(R.id.rootContainer)
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(rootContainer)

        swipeRefresh = findViewById(R.id.swipeRefresh)
        progressBar = findViewById(R.id.topProgress)
        webView = findViewById(R.id.webView)

        swipeRefresh.setColorSchemeColors(
            Color.parseColor("#38BDF8"),
            Color.parseColor("#34D399")
        )
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor("#0B1426"))
        swipeRefresh.setOnRefreshListener {
            if (isShowingOfflinePage) {
                loadHeimdalOnline()
            } else {
                webView.reload()
            }
        }
        // Only pull-to-refresh when WebView is scrolled to top
        swipeRefresh.setOnChildScrollUpCallback { _, _ -> webView.scrollY > 0 }

        configureWebView()
        requestRuntimePermissionsIfNeeded()
        val handledDirectUrl = handleIncomingIntent(intent)
        setupBackNavigation()

        if (!handledDirectUrl) {
            if (savedInstanceState != null) {
                webView.restoreState(savedInstanceState)
            } else if (isNetworkAvailable()) {
                loadHeimdalOnline()
            } else {
                loadOfflineFallback()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onPause() {
        flushCookiesQuietly()
        super.onPause()
    }

    override fun onStop() {
        flushCookiesQuietly()
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        flushCookiesQuietly()
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        flushCookiesQuietly()
        ScreenMirrorService.onFrameCallback = null
        ScreenMirrorService.onStateCallback = null
        webView.removeJavascriptInterface("HeimdalNative")
        webView.destroy()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.setBackgroundColor(Color.parseColor("#050914"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(false)
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = false
            displayZoomControls = false
            cacheMode = if (isNetworkAvailable()) {
                WebSettings.LOAD_DEFAULT
            } else {
                WebSettings.LOAD_CACHE_ELSE_NETWORK
            }
            userAgentString = "$userAgentString HeimdalAndroid/${BuildConfig.VERSION_NAME}"
        }

        ScreenMirrorService.onFrameCallback = { dataUrl ->
            val escaped = JSONObject.quote(dataUrl)
            webView.post {
                webView.evaluateJavascript(
                    "window.__heimdalOnScreenFrame && window.__heimdalOnScreenFrame($escaped);",
                    null
                )
            }
        }
        ScreenMirrorService.onStateCallback = { state, reason ->
            notifyMirrorStateToWeb(state, reason)
        }

        webView.addJavascriptInterface(
            HeimdalNativeBridge(
                context = this,
                onOpenExternal = { externalUrl ->
                    runOnUiThread { openInCustomTab(externalUrl) }
                },
                onStartScreenMirror = { quality ->
                    pendingMirrorQuality = quality
                    runOnUiThread {
                        val mgr = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                        mediaProjectionLauncher.launch(mgr.createScreenCaptureIntent())
                    }
                    true
                },
                onStopScreenMirror = {
                    val stopIntent = Intent(this, ScreenMirrorService::class.java).apply {
                        action = ScreenMirrorService.ACTION_STOP
                    }
                    startService(stopIntent)
                }
            ),
            "HeimdalNative"
        )

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    val chooser = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(chooser)
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val originHost = request.origin?.host?.lowercase() ?: ""
                if (originHost == ALLOWED_HOST &&
                    request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                ) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    request.deny()
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: return false
                val host = uri.host?.lowercase() ?: ""

                // Handle custom Heimdal deep links directly inside the app
                if (scheme == "heimdal") {
                    dispatchDeepLinkFromUri(uri)
                    return true
                }

                // Keep GitHub Pages app URLs inside WebView
                if (scheme == "https" && host == ALLOWED_HOST) {
                    return false
                }

                // Open Google OAuth & external links in Chrome Custom Tab (required by Google OAuth policy)
                if (scheme == "https" || scheme == "http") {
                    openInCustomTab(uri.toString())
                    return true
                }

                // Handle mailto:, tel:, etc.
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                swipeRefresh.isRefreshing = false
                progressBar.visibility = View.GONE
                val parsedHost = url?.let { Uri.parse(it).host }
                if (parsedHost != null && parsedHost.equals(ALLOWED_HOST, ignoreCase = true)) {
                    isShowingOfflinePage = false
                    pageLoadedOnce = true
                    flushCookiesQuietly()
                    flushPendingDeepLink()
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true && !pageLoadedOnce && !isNetworkAvailable()) {
                    swipeRefresh.isRefreshing = false
                    loadOfflineFallback()
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            try {
                val req = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimeType)
                    addRequestHeader("User-Agent", userAgent)
                    val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                    setTitle(fileName)
                    setDescription("Downloading from Heimdal")
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                }
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(req)
            } catch (_: Exception) {
                openInCustomTab(url)
            }
        }
    }

    private fun loadHeimdalOnline() {
        isShowingOfflinePage = false
        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
        webView.loadUrl(HEIMDAL_START_URL)
    }

    private fun loadOfflineFallback() {
        isShowingOfflinePage = true
        webView.loadUrl("file:///android_asset/offline.html")
    }

    private fun flushCookiesQuietly() {
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
            // Ignore CookieManager flush failures on older devices
        }
    }

    private fun openInCustomTab(url: String) {
        try {
            val darkColors = CustomTabColorSchemeParams.Builder()
                .setToolbarColor(Color.parseColor("#050914"))
                .setNavigationBarColor(Color.parseColor("#050914"))
                .setSecondaryToolbarColor(Color.parseColor("#0B1426"))
                .build()
            val customTabsIntent = CustomTabsIntent.Builder()
                .setColorScheme(CustomTabsIntent.COLOR_SCHEME_DARK)
                .setDefaultColorSchemeParams(darkColors)
                .setShowTitle(false)
                .setShareState(CustomTabsIntent.SHARE_STATE_OFF)
                .setInstantAppsEnabled(false)
                .build()
            customTabsIntent.launchUrl(this, Uri.parse(url))
        } catch (_: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {
                // Ignore if no browser installed
            }
        }
    }

    private fun handleIncomingIntent(intent: Intent?): Boolean {
        if (intent == null) return false

        // 1. Handle Android Share Sheet (ACTION_SEND text/plain)
        if (Intent.ACTION_SEND == intent.action && intent.type == "text/plain") {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty().trim()
            val sharedTitle = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty().trim()
            val isUrl = sharedText.startsWith("http://") || sharedText.startsWith("https://")
            val json = JSONObject().apply {
                put("type", "shared-text")
                if (sharedTitle.isNotEmpty()) put("sharedTitle", sharedTitle.take(160))
                if (isUrl) {
                    put("sharedUrl", sharedText.take(1024))
                } else if (sharedText.isNotEmpty()) {
                    put("sharedText", sharedText.take(4000))
                }
            }.toString()
            queueOrDispatchDeepLink(json)
            return false
        }

        // 2. Handle custom deep link (heimdal://...) or verified App Link
        val uri = intent.data ?: return false
        if (uri.scheme?.equals("heimdal", ignoreCase = true) == true) {
            return dispatchDeepLinkFromUri(uri)
        } else if (uri.scheme?.equals("https", ignoreCase = true) == true &&
            uri.host?.equals(ALLOWED_HOST, ignoreCase = true) == true
        ) {
            val oauthCallbackUrl = buildSafeOAuthCallbackUrl(uri)
            if (oauthCallbackUrl != null) {
                loadUrlDirectlyInWebView(oauthCallbackUrl)
                return true
            }
            val route = uri.getQueryParameter("route")
            val action = uri.getQueryParameter("action")
            if (!route.isNullOrBlank() || !action.isNullOrBlank()) {
                val targetUrl = uri.toString()
                if (pageLoadedOnce) {
                    webView.loadUrl(targetUrl)
                    return true
                }
            }
        }
        return false
    }

    private fun buildSafeOAuthCallbackUrl(uri: Uri): String? {
        val allowedQueryKeys = setOf(
            "code",
            "error",
            "error_code",
            "error_description",
            "type",
            "state"
        )
        val allowedFragmentKeys = setOf(
            "access_token",
            "refresh_token",
            "expires_in",
            "expires_at",
            "token_type",
            "provider_token",
            "provider_refresh_token",
            "type",
            "error",
            "error_code",
            "error_description"
        )

        val safeQueryBuilder = Uri.parse(HEIMDAL_START_URL).buildUpon()
        var hasAuthParam = false

        for (key in uri.queryParameterNames) {
            val normalizedKey = key.lowercase()
            if (normalizedKey in allowedQueryKeys) {
                val value = uri.getQueryParameter(key)
                if (!value.isNullOrEmpty()) {
                    safeQueryBuilder.appendQueryParameter(key, value)
                    hasAuthParam = true
                }
            }
        }

        val rawFragment = uri.encodedFragment.orEmpty()
        val safeFragmentParts = mutableListOf<String>()
        if (rawFragment.isNotEmpty()) {
            for (pair in rawFragment.split("&")) {
                val eqIdx = pair.indexOf('=')
                if (eqIdx <= 0) continue
                val rawKey = pair.substring(0, eqIdx)
                val normalizedKey = Uri.decode(rawKey).lowercase()
                if (normalizedKey in allowedFragmentKeys) {
                    safeFragmentParts.add(pair)
                    hasAuthParam = true
                }
            }
        }

        if (!hasAuthParam) return null
        val built = safeQueryBuilder.build().toString()
        return if (safeFragmentParts.isNotEmpty()) {
            "$built#${safeFragmentParts.joinToString("&")}"
        } else {
            built
        }
    }

    private fun loadUrlDirectlyInWebView(targetUrl: String) {
        isShowingOfflinePage = false
        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
        webView.post {
            webView.loadUrl(targetUrl)
            flushCookiesQuietly()
        }
    }

    private fun dispatchDeepLinkFromUri(uri: Uri): Boolean {
        val action = (uri.host ?: uri.path ?: "").trim('/').lowercase()
        if (action == "auth-callback") {
            val callbackUrl = buildSafeOAuthCallbackUrl(uri)
            loadUrlDirectlyInWebView(callbackUrl ?: HEIMDAL_START_URL)
            return true
        }
        val obj = JSONObject()
        when (action) {
            "capture" -> {
                obj.put("type", "capture")
                uri.getQueryParameter("title")?.let { obj.put("sharedTitle", it) }
                uri.getQueryParameter("text")?.let { obj.put("sharedText", it) }
                uri.getQueryParameter("url")?.let { obj.put("sharedUrl", it) }
            }
            "focus", "toggle-focus" -> obj.put("type", "toggle-focus")
            "toggle-task" -> {
                val taskId = uri.getQueryParameter("id")?.trim().orEmpty()
                if (taskId.isEmpty()) return false
                obj.put("type", "toggle-task")
                obj.put("taskId", taskId)
            }
            "tasks" -> {
                obj.put("type", "navigate")
                obj.put("route", "productivity")
            }
            "pair" -> {
                obj.put("type", "pair")
                uri.getQueryParameter("code")?.trim()?.takeIf { it.isNotEmpty() }?.let {
                    obj.put("pairingCode", it.take(32))
                }
            }
            "pilot-approve" -> {
                obj.put("type", "pilot-approve")
                uri.getQueryParameter("actionId")?.trim()?.takeIf { it.isNotEmpty() }?.let {
                    obj.put("actionId", it.take(120))
                }
            }
            "pc-command", "pc" -> {
                obj.put("type", "pc-command")
                uri.getQueryParameter("prompt")?.trim()?.takeIf { it.isNotEmpty() }?.let {
                    obj.put("commandPrompt", it.take(320))
                }
                uri.getQueryParameter("tool")?.trim()?.takeIf { it.isNotEmpty() }?.let {
                    obj.put("toolName", it.take(80))
                }
            }
            "orb-listen", "listen" -> {
                obj.put("type", "orb-listen")
            }
            "orb" -> {
                obj.put("type", "orb")
            }
            "ai", "voice" -> {
                obj.put("type", "navigate")
                obj.put("route", "intelligence")
            }
            "remote", "mirror", "remote-desktop" -> {
                obj.put("type", "navigate")
                obj.put("route", "remote")
            }
            "retry" -> {
                loadHeimdalOnline()
                return true
            }
            else -> {
                obj.put("type", "navigate")
                obj.put("route", if (action.isNotEmpty()) action else "command-center")
            }
        }
        queueOrDispatchDeepLink(obj.toString())
        return false
    }

    private fun queueOrDispatchDeepLink(jsonPayload: String) {
        pendingDeepLinkJson = jsonPayload
        if (pageLoadedOnce && !isShowingOfflinePage) {
            flushPendingDeepLink()
        }
    }

    private fun notifyMirrorStateToWeb(state: String, reason: String?) {
        val stateQuoted = JSONObject.quote(state)
        val reasonQuoted = if (reason != null) JSONObject.quote(reason) else "undefined"
        webView.post {
            webView.evaluateJavascript(
                "window.__heimdalOnScreenMirrorState && window.__heimdalOnScreenMirrorState($stateQuoted, $reasonQuoted);",
                null
            )
        }
    }

    private fun flushPendingDeepLink() {
        val payload = pendingDeepLinkJson ?: return
        pendingDeepLinkJson = null
        val script = "window.__heimdalDispatchDeepLink && window.__heimdalDispatchDeepLink($payload);"
        webView.post { webView.evaluateJavascript(script, null) }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack() && !isShowingOfflinePage) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun requestRuntimePermissionsIfNeeded() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    private fun isNetworkAvailable(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    companion object {
        const val ALLOWED_HOST = "trippleaisysytems.github.io"
        const val HEIMDAL_START_URL = "https://trippleaisysytems.github.io/HEIMDAL/"
    }
}
