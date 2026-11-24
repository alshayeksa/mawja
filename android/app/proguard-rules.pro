# WebRTC تُستدعى أصنافها من الكود الأصلي (JNI)، فلا تُحذف ولا تُعاد تسميتها
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**
