plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "io.orbital.frontier"
    compileSdk = 35
    defaultConfig {
        applicationId = "io.orbital.frontier"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "0.3.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].assets.srcDir("../../game/dist")
}
tasks.named("preBuild") {
    doFirst {
        // The web build ships the meshoptimized pack when present (the game
        // loader prefers it and falls back to the raw GLB) — accept either.
        check((file("../../game/dist/frontier-opt.glb").isFile || file("../../game/dist/frontier.glb").isFile) && file("../../game/dist/bundle.js").isFile && file("../../game/dist/index.html").isFile) {
            "Build the game bundle with npm run build:game first"
        }
    }
}
