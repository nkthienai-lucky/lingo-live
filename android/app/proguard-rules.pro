# Preserve Capacitor runtime & custom @CapacitorPlugin bridges under R8/ProGuard.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

-keep class com.lingolive.app.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}

-keep class com.getcapacitor.** { *; }
-keep class com.getcapacitor.community.database.sqlite.** { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public void *(com.getcapacitor.PluginCall);
}

# Compile-only annotations referenced by Tink/AndroidX Security (transitive via SQLite plugin).
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
