package tv.kara.app

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Channels of plain playlists. A web page may only read a stream when its server says so, and most
 * TV servers don't (they expect a TV player). While a channel is on, the app fetches the stream for
 * the page and adds that permission.
 */
object Streams {
    private val HLS = Regex("mpegurl", RegexOption.IGNORE_CASE)

    /** Opens an address and follows its redirects, also from http to https and back. */
    fun open(address: String, headers: Map<String, String> = emptyMap()): HttpURLConnection {
        var url = URL(address)
        repeat(6) {
            if (url.protocol != "http" && url.protocol != "https") throw IOException("not a web address")
            val con = url.openConnection() as HttpURLConnection
            con.connectTimeout = 15_000
            con.readTimeout = 30_000
            con.instanceFollowRedirects = false
            headers.forEach { (k, v) -> con.setRequestProperty(k, v) }
            if (con.responseCode !in listOf(301, 302, 303, 307, 308)) return con
            val to = con.getHeaderField("Location") ?: throw IOException("lost redirect")
            con.disconnect()
            url = URL(url, to)
        }
        throw IOException("too many redirects")
    }

    fun answer(request: WebResourceRequest): WebResourceResponse? {
        if (request.isForMainFrame || request.method != "GET") return null
        val sent = request.requestHeaders
        // pictures and styles don't need it
        val accept = sent.entries.firstOrNull { it.key.equals("Accept", true) }?.value ?: ""
        if (accept.startsWith("image/") || accept.startsWith("text/css")) return null
        return try {
            val con = open(request.url.toString(), sent.filterKeys { it.equals("Range", true) || it.equals("User-Agent", true) })
            val type = con.contentType ?: ""
            val status = con.responseCode
            var body = (if (status >= 400) con.errorStream else con.inputStream) ?: ByteArrayInputStream(ByteArray(0))
            // a list of pieces that came from another address: its short addresses are relative to that one
            if (status == 200 && con.url.toString() != request.url.toString() && (HLS.containsMatchIn(type) || con.url.path.endsWith(".m3u8", true))) {
                body = ByteArrayInputStream(absolute(body.bufferedReader().use { it.readText() }, con.url).toByteArray())
            }
            val back = mutableMapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "no-store")
            con.getHeaderField("Content-Range")?.let { back["Content-Range"] = it }
            WebResourceResponse(type.substringBefore(';').ifBlank { "application/octet-stream" }, null, status, con.responseMessage?.ifBlank { null } ?: "OK", back, body)
        } catch (e: Exception) {
            WebResourceResponse("text/plain", "utf-8", 502, "No answer", mapOf("Access-Control-Allow-Origin" to "*"), ByteArrayInputStream(ByteArray(0)))
        }
    }

    private val URI = Regex("URI=\"([^\"]+)\"")

    private fun absolute(list: String, from: URL): String = list.lines().joinToString("\n") { line ->
        when {
            line.isBlank() -> line
            line.startsWith("#") -> URI.replace(line) { "URI=\"${full(it.groupValues[1], from)}\"" }
            else -> full(line.trim(), from)
        }
    }

    private fun full(address: String, from: URL): String = try {
        URL(from, address).toString()
    } catch (e: Exception) {
        address // "data:" and the like
    }
}
