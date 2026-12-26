package io.orbital.frontier

import android.app.Activity
import android.os.Bundle
import android.webkit.*
import java.io.ByteArrayInputStream
import java.io.IOException

// Serve only local packaged assets. A secure origin keeps WebGL, fetch and
// persistent saves usable without file URL access or a network server.
class MainActivity : Activity() {
    private lateinit var game: WebView
    private val host = "appassets.androidplatform.net"

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        game = WebView(this)
        setContentView(game)
        with(game.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        game.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse {
                val url = req.url
                val path = url.path.orEmpty().removePrefix("/")
                if (url.scheme == "https" && url.host == host && !path.contains("..")) {
                    val type = when (path.substringAfterLast('.')) {
                        "js", "mjs" -> "application/javascript"
                        "css" -> "text/css"
                        "wasm" -> "application/wasm"
                        "html" -> "text/html"
                        "glb" -> "model/gltf-binary"
                        "json" -> "application/json"
                        "css" -> "text/css"
                        "png" -> "image/png"
                        "ttf" -> "font/ttf"
                        else -> "application/octet-stream"
                    }
                    try {
                        return WebResourceResponse(type, null, assets.open(path))
                    } catch (_: IOException) { /* Return the same local 404 below. */ }
                }
                return WebResourceResponse("text/plain", "UTF-8", 404, "Missing asset",
                    emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }
        game.loadUrl("https://$host/index.html")
    }

    override fun onPause() {
        game.evaluateJavascript("window.dispatchEvent(new Event('flightpause'))",null)
        game.onPause()
        super.onPause()
    }
    override fun onResume() { super.onResume(); game.onResume() }
    override fun onDestroy() { game.destroy(); super.onDestroy() }
}
