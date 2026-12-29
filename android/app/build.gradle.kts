import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// إعداد Firebase (الإشعارات): الملف خارج git. بدونه يُبنى التطبيق ويعمل، لكن بلا إشعارات.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

// توقيع نسخة النشر (Google Play): القيم من متغيرات البيئة في GitHub، أو من android/keystore.properties محليًا.
// الملف والمفتاح خارج git. بدونهما تُبنى نسخة النشر غير موقّعة.
val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
fun signingValue(name: String): String? = System.getenv(name) ?: keystoreProperties.getProperty(name)

// رقم البناء: رقم تشغيل GitHub عند البناء هناك، و1 محليًا
val buildNumber = (System.getenv("MAWJA_BUILD_NUMBER") ?: "1").toInt()

android {
    namespace = "ai.alshaye.mawja"
    // مكتبات Compose الحالية تشترط البناء على 37.1 أو أحدث. targetSdk مستقل عنه.
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        applicationId = "ai.alshaye.mawja"
        minSdk = 26
        targetSdk = 36
        versionCode = buildNumber
        versionName = "1.3.1"
    }

    signingConfigs {
        val keystore = signingValue("MAWJA_KEYSTORE_FILE")
        if (keystore != null) {
            create("release") {
                storeFile = rootProject.file(keystore)
                storePassword = signingValue("MAWJA_KEYSTORE_PASSWORD")
                keyAlias = signingValue("MAWJA_KEY_ALIAS")
                keyPassword = signingValue("MAWJA_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    // اختبار تشفير المحادثات على JVM مقابل المتجه المرجعي
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
    implementation(platform("androidx.compose:compose-bom:2026.11.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.13.0")

    // WebRTC الأصلية (حزمة org.webrtc) مبنية وجاهزة
    implementation("io.getstream:stream-webrtc-android:1.3.10")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
    // إشعار المكالمة الواردة والتطبيق مغلق (FCM، مجاني)
    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-messaging")
    // مكتبات Google تجلب نسخة قديمة من Fragment لا تتوافق مع طلب الأذونات الحديث
    implementation("androidx.fragment:fragment:1.9.1")
    // توليد رمز QR
    implementation("com.google.zxing:core:3.5.3")
}
