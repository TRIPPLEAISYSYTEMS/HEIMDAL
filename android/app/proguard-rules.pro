# Preserve Heimdal JavaScript bridge methods exposed to WebView
-keepclassmembers class com.trippleaisystems.heimdal.HeimdalNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.trippleaisystems.heimdal.HeimdalNativeBridge { *; }

# Preserve AppWidget providers and Alarm BroadcastReceiver
-keep public class com.trippleaisystems.heimdal.FocusWidgetProvider { *; }
-keep public class com.trippleaisystems.heimdal.QuickActionsWidgetProvider { *; }
-keep public class com.trippleaisystems.heimdal.TasksWidgetProvider { *; }
-keep public class com.trippleaisystems.heimdal.HeimdalAiWidgetProvider { *; }
-keep public class com.trippleaisystems.heimdal.HeimdalAlarmReceiver { *; }
-keep public class com.trippleaisystems.heimdal.ScreenMirrorService { *; }
-keep public class com.trippleaisystems.heimdal.HeimdalRemoteAccessibilityService { *; }
-keep class com.trippleaisystems.heimdal.AuthVaultStore { *; }
