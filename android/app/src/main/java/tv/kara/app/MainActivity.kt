package tv.kara.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.IOException

/**
 * The KaraTV screens (the same app as on the PC) in a full-screen web view. The files are inside
 * the app and served from https://appassets.androidplatform.net, so your login, token and history
 * stay in this app's own storage on the Fire Stick. Films and episodes open in PlayerActivity.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var loader: WebViewAssetLoader
    private lateinit var updater: Updater
    private lateinit var phoneLink: PhoneLink

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // the test copy can be inspected from the PC (never the real app)
        if (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        loader = WebViewAssetLoader.Builder()
            .addPathHandler("/", SpaHandler())
            .build()

        web = WebView(this).apply {
            setBackgroundColor(0xFF0D1220.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            // the IPTV provider is often plain http while the app page is https
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            // "AmazonFireTV": the screens use it to tell a Fire Stick (remote with CH buttons) from
            // others; the WebView may hide the device model
            settings.userAgentString = settings.userAgentString + " KaraTV/1.0" +
                (if (android.os.Build.MANUFACTURER.equals("Amazon", ignoreCase = true)) " AmazonFireTV" else "")
            isFocusable = true
            isFocusableInTouchMode = true
            addJavascriptInterface(Bridge(), "KaraTVNative")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    loader.shouldInterceptRequest(request.url)

                // links to other sites stay out of the app
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    request.url.host != HOST

                override fun onPageFinished(view: WebView, url: String) {
                    deliverPending()
                    // the page may start before the app window has the focus: select the first item then
                    view.postDelayed({
                        view.evaluateJavascript(
                            "(function(){if(matchMedia('(pointer: coarse)').matches&&navigator.maxTouchPoints>0)return;var a=document.activeElement;if(!a||a===document.body||!a.matches('[data-nav]')){var e=document.querySelector('main [data-autofocus]')||document.querySelector('main [data-nav]')||document.querySelector('[data-nav]');if(e)e.focus();}})()",
                            null,
                        )
                    }, 1200)
                }
            }
        }
        updater = Updater(this) { msg ->
            web.post { web.evaluateJavascript("window.__karatvUpdate && window.__karatvUpdate($msg)", null) }
        }
        phoneLink = PhoneLink(resources.openRawResource(R.raw.phone_link).bufferedReader().use { it.readText() }) { link ->
            web.post { web.evaluateJavascript("window.__karatvLink && window.__karatvLink(${JSONObject.quote(link)})", null) }
        }
        setContentView(web)
        web.requestFocus()
        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(startUrl(intent))
    }

    /** A KaraTV address handed to the app (e.g. from the PC for testing) opens that screen. */
    private fun startUrl(i: Intent?): String = i?.dataString?.takeIf { it.startsWith("https://$HOST/") } ?: "https://$HOST/"

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.dataString?.startsWith("https://$HOST/") == true) web.loadUrl(startUrl(intent))
    }

    /**
     * Home pressed (or another app opened) while a live channel is on: leave the channel, so the
     * stream is really closed — the subscription allows one at a time. Films are not affected:
     * they play in PlayerActivity, which keeps its own position.
     */
    override fun onStop() {
        super.onStop()
        web.evaluateJavascript(
            "(function(){if(location.pathname.indexOf('/watch')===0){document.querySelectorAll('video').forEach(function(v){v.pause();});" +
                "var t=document.activeElement||document.body;t.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));}})()",
            null,
        )
    }

    override fun onDestroy() {
        updater.close()
        phoneLink.close()
        super.onDestroy()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
    }

    /** The remote's Back goes to the app as Esc (it only leaves the player; elsewhere it does nothing). */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) sendKey("Escape")
            return true
        }
        if (event.keyCode == KeyEvent.KEYCODE_MENU) {
            if (event.action == KeyEvent.ACTION_DOWN) sendKey("ContextMenu")
            return true
        }
        // the remote's channel and media buttons, under the names the page knows
        val name = when (event.keyCode) {
            KeyEvent.KEYCODE_CHANNEL_UP -> "ChannelUp"
            KeyEvent.KEYCODE_CHANNEL_DOWN -> "ChannelDown"
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "MediaPlayPause"
            KeyEvent.KEYCODE_MEDIA_REWIND -> "MediaRewind"
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "MediaFastForward"
            else -> null
        }
        if (name != null) {
            if (event.action == KeyEvent.ACTION_DOWN) sendKey(name)
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    private fun sendKey(key: String) {
        web.evaluateJavascript(
            "(function(){var t=document.activeElement||document.body;t.dispatchEvent(new KeyboardEvent('keydown',{key:'$key',bubbles:true,cancelable:true}));})()",
            null,
        )
    }

    // --- the film player ----------------------------------------------------------------------

    @Deprecated("startActivityForResult is enough here")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PLAY) return
        val result = data?.getStringExtra(PlayerActivity.RESULT) ?: Progress.read(this) ?: return
        Progress.clear(this)
        web.evaluateJavascript("window.__karatvPlayerDone && window.__karatvPlayerDone($result)", null)
    }

    /** Progress kept by the player when the app was closed while a film was on. */
    private fun deliverPending() {
        val pending = Progress.read(this) ?: return
        val o = JSONObject(pending).put("action", "restore")
        web.evaluateJavascript("window.__karatvPlayerDone && window.__karatvPlayerDone($o)") { done ->
            if (done == "true") Progress.clear(this)
        }
    }

    inner class Bridge {
        @JavascriptInterface fun isApp(): Boolean = true
        @JavascriptInterface fun version(): String =
            packageManager.getPackageInfo(packageName, 0).versionName ?: "0"

        /** Bring the newest KaraTV from GitHub and install it → window.__karatvUpdate({state, …}) */
        @JavascriptInterface fun update() = updater.start()

        /** The page for the phone, open while its QR code is on screen → window.__karatvLink(link) */
        @JavascriptInterface fun phoneLink(): String = phoneLink.open()
        @JavascriptInterface fun phoneLinkClose() = phoneLink.close()

        /** Close the app (asked first on the page: double Back in the main menu). */
        @JavascriptInterface fun exit() {
            runOnUiThread { finish() }
        }

        /**
         * A web request made by the app instead of the page: Real-Debrid refuses requests from the
         * app's built-in browser (no CORS answer for its address), so the page asks here.
         * {url, method, headers:{}, body?} → window.__karatvHttp(id, {status, body} | {error})
         */
        @JavascriptInterface fun request(id: String, json: String) {
            Thread {
                val result = JSONObject()
                try {
                    val req = JSONObject(json)
                    val url = java.net.URL(req.getString("url"))
                    if (url.protocol != "https" || !(url.host == "real-debrid.com" || url.host.endsWith(".real-debrid.com"))) {
                        throw IllegalArgumentException("not allowed")
                    }
                    val con = url.openConnection() as java.net.HttpURLConnection
                    con.requestMethod = req.optString("method", "GET")
                    con.connectTimeout = 15_000
                    con.readTimeout = 30_000
                    req.optJSONObject("headers")?.let { h -> h.keys().forEach { k -> con.setRequestProperty(k, h.getString(k)) } }
                    if (req.has("body")) {
                        con.doOutput = true
                        con.outputStream.use { it.write(req.getString("body").toByteArray()) }
                    }
                    val status = con.responseCode
                    val stream = if (status >= 400) con.errorStream else con.inputStream
                    result.put("status", status)
                    result.put("body", stream?.bufferedReader()?.use { it.readText() } ?: "")
                    con.disconnect()
                } catch (e: Exception) {
                    result.put("error", e.message ?: "request failed")
                }
                web.post {
                    web.evaluateJavascript("window.__karatvHttp && window.__karatvHttp(${JSONObject.quote(id)}, $result)", null)
                }
            }.start()
        }

        /**
         * A TV guide file from one of the free guide sites: downloaded (at most every 12 hours),
         * unpacked and kept in the app's cache; the page reads it from /__guide/<file>.
         * → window.__karatvGuide(id, {path} | {error})
         */
        @JavascriptInterface fun guide(id: String, url: String) {
            Thread {
                val result = JSONObject()
                val dir = java.io.File(cacheDir, "guide").apply { mkdirs() }
                val name = Integer.toHexString(url.hashCode()) + ".xml"
                val file = java.io.File(dir, name)
                try {
                    val u = java.net.URL(url)
                    if (u.protocol != "https" || u.host !in GUIDE_HOSTS) throw IllegalArgumentException("not allowed")
                    if (!file.exists() || System.currentTimeMillis() - file.lastModified() > 12 * 3600_000L) {
                        val con = u.openConnection() as java.net.HttpURLConnection
                        con.connectTimeout = 15_000
                        con.readTimeout = 60_000
                        con.instanceFollowRedirects = true
                        if (con.responseCode != 200) throw IOException("status ${con.responseCode}")
                        val raw = java.io.BufferedInputStream(con.inputStream)
                        raw.mark(4)
                        val gz = raw.read() == 0x1f && raw.read() == 0x8b
                        raw.reset()
                        val input = if (gz) java.util.zip.GZIPInputStream(raw) else raw
                        val part = java.io.File(dir, "$name.part")
                        input.use { i -> part.outputStream().use { o -> i.copyTo(o) } }
                        con.disconnect()
                        file.delete()
                        if (!part.renameTo(file)) throw IOException("could not keep the guide")
                    }
                    result.put("path", "/__guide/$name")
                } catch (e: Exception) {
                    // offline or the site is down: the last copy is better than nothing
                    if (file.exists()) result.put("path", "/__guide/$name") else result.put("error", e.message ?: "guide failed")
                }
                web.post {
                    web.evaluateJavascript("window.__karatvGuide && window.__karatvGuide(${JSONObject.quote(id)}, $result)", null)
                }
            }.start()
        }

        /** {key, url, title, start, subs:[{url, lang, label}], next:boolean} */
        @JavascriptInterface fun play(json: String) {
            runOnUiThread {
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(this@MainActivity, PlayerActivity::class.java).putExtra(PlayerActivity.REQUEST, json), PLAY)
            }
        }
    }

    /** The app's files; any address that isn't a file gets the app page (it shows the right screen). */
    private inner class SpaHandler : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse? {
            val clean = path.substringBefore('?').trimStart('/')
            if (clean.startsWith("__guide/")) {
                val f = java.io.File(java.io.File(cacheDir, "guide"), clean.removePrefix("__guide/").substringAfterLast('/'))
                return if (f.exists()) WebResourceResponse("application/xml", "utf-8", f.inputStream()) else null
            }
            val file = if (clean.isEmpty() || !clean.substringAfterLast('/').contains('.')) "index.html" else clean
            return try {
                WebResourceResponse(mime(file), null, assets.open("www/$file"))
            } catch (e: IOException) {
                if (file == "index.html") null else try {
                    WebResourceResponse("text/html", "utf-8", assets.open("www/index.html"))
                } catch (e2: IOException) { null }
            }
        }
    }

    private fun mime(f: String) = when (f.substringAfterLast('.').lowercase()) {
        "html" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "ico" -> "image/x-icon"
        "woff2" -> "font/woff2"
        "woff" -> "font/woff"
        "txt" -> "text/plain"
        else -> "application/octet-stream"
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        private val GUIDE_HOSTS = setOf("epgshare01.online", "iptv-epg.org")
        private const val PLAY = 7
    }
}
