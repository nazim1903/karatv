import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// signing key: kept outside the repo (android/keystore.properties points to it)
val keyProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "tv.kara.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "tv.kara.app"
        minSdk = 22 // Fire OS 5 and later
        targetSdk = 35
        versionCode = 12
        versionName = "1.11"
    }

    signingConfigs {
        if (keyProps.isNotEmpty()) create("release") {
            storeFile = file(keyProps.getProperty("storeFile"))
            storePassword = keyProps.getProperty("storePassword")
            keyAlias = keyProps.getProperty("keyAlias")
            keyPassword = keyProps.getProperty("keyPassword")
        }
    }

    buildTypes {
        // a test copy that installs next to the real one and can be driven from the PC
        debug {
            applicationIdSuffix = ".test"
            resValue("string", "app_name", "KaraTV test")
            // trying the updater without a real release: -PupdateUrl=http://… (test copy only)
            resValue("string", "update_url", (project.findProperty("updateUrl") as String?) ?: "https://github.com/nazim1903/karatv/releases/latest/download/KaraTV.apk")
            (project.findProperty("testCode") as String?)?.let { defaultConfig.versionCode = it.toInt() }
            (project.findProperty("testName") as String?)?.let { defaultConfig.versionName = it }
        }
        release {
            resValue("string", "app_name", "KaraTV")
            resValue("string", "update_url", "https://github.com/nazim1903/karatv/releases/latest/download/KaraTV.apk")
            isMinifyEnabled = false
            if (keyProps.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // the KaraTV screens: built by `npm run build:android` into dist-android/client
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/web"))
}

val copyWeb by tasks.registering(Copy::class) {
    from(rootProject.file("../dist-android/client"))
    into(layout.buildDirectory.dir("generated/web/www"))
}
tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
}
