package tv.kara.app

import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.Executors

/**
 * "Scan with your phone" in Settings: while the code is on the TV, the app serves one small page
 * on the home network where the playlist link can be pasted, and hands the link to the screen.
 * The address holds a random secret (only someone who sees the TV knows it); nothing leaves the
 * home network and nothing is kept here.
 */
class PhoneLink(private val page: String, private val onLink: (String) -> Unit) {
    private var server: ServerSocket? = null

    /** Open the page → its address for the QR code, or "" when there is no home network. */
    @Synchronized fun open(): String {
        close()
        val ip = homeAddress() ?: return ""
        val secret = ByteArray(9).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        val s = try {
            ServerSocket().apply { bind(InetSocketAddress(ip, 0)) }
        } catch (e: Exception) {
            return ""
        }
        server = s
        // phones open spare connections: one idle one must not hold up the rest
        val pool = Executors.newFixedThreadPool(4)
        Thread {
            try {
                while (true) {
                    val c = s.accept()
                    pool.execute {
                        try {
                            c.use { answer(it, "/$secret") }
                        } catch (e: Exception) {
                            /* the phone went away */
                        }
                    }
                }
            } catch (e: Exception) {
                /* closed */
            } finally {
                pool.shutdown()
            }
        }.start()
        return "http://${ip.hostAddress}:${s.localPort}/$secret"
    }

    @Synchronized fun close() {
        server?.close()
        server = null
    }

    private fun answer(c: Socket, path: String) {
        c.soTimeout = 5_000
        val input = c.getInputStream().buffered()
        val head = StringBuilder()
        while (!head.endsWith("\r\n\r\n")) {
            val b = input.read()
            if (b < 0 || head.length > 8192) return
            head.append(b.toChar())
        }
        val lines = head.split("\r\n")
        val first = lines[0].split(" ")
        if (first.size < 2 || first[1] != path) return send(c, "404 Not Found", "Not found")
        when (first[0]) {
            "GET" -> send(c, "200 OK", page, "text/html")
            "POST" -> {
                val size = lines.firstOrNull { it.startsWith("content-length:", ignoreCase = true) }?.substringAfter(':')?.trim()?.toIntOrNull() ?: 0
                if (size !in 1..4096) return send(c, "400 Bad Request", "No link")
                val body = ByteArray(size)
                var n = 0
                while (n < size) {
                    val r = input.read(body, n, size - n)
                    if (r < 0) return
                    n += r
                }
                send(c, "200 OK", "ok")
                onLink(String(body, Charsets.UTF_8))
            }
            else -> send(c, "405 Method Not Allowed", "No")
        }
    }

    private fun send(c: Socket, status: String, body: String, type: String = "text/plain") {
        val b = body.toByteArray()
        val o = c.getOutputStream()
        o.write("HTTP/1.1 $status\r\nContent-Type: $type; charset=utf-8\r\nContent-Length: ${b.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray())
        o.write(b)
        o.flush()
    }

    /** This device's address on the home network (Wi-Fi or cable, not a VPN). */
    private fun homeAddress(): InetAddress? = try {
        NetworkInterface.getNetworkInterfaces().toList()
            .filter { it.isUp && !it.isLoopback && !it.isPointToPoint && !it.name.startsWith("tun") }
            .sortedBy { if (it.name.startsWith("wlan") || it.name.startsWith("eth")) 0 else 1 }
            .flatMap { it.inetAddresses.toList() }
            .firstOrNull { it is Inet4Address && it.isSiteLocalAddress }
    } catch (e: Exception) {
        null
    }
}
