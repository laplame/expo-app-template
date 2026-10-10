# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

-keepattributes Signature,InnerClasses,EnclosingMethod,*Annotation*
-keepattributes SourceFile,LineNumberTable

# react-native-reanimated y worklets (JNI y reflexión)
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# MetaMask Android SDK no publica reglas de R8. La sesión y el intercambio de
# claves se decodifican con Gson (TypeToken) y kotlinx.serialization. Ofuscar
# esas clases rompe la conexión. Se conservan completas; el resto de la app sí pasa por R8.
-keep class io.metamask.** { *; }
-keep class io.metamask.reactnativesdk.** { *; }
-dontwarn io.metamask.**

# Add any project specific keep options here:
