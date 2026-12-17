package com.maglev.engine.util

import com.maglev.engine.browser.LocalHost
import java.io.IOException
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.Proxy
import java.net.URL

/**
 * Keeps an outside site from sending Maglev to the user's own network or to the phone itself. Where a request starts is
 * what the user typed or subscribed to: a start on the own network (a NAS, a self-hosted feed) may redirect anywhere, as
 * before. No outside host, the start or a later hop, may redirect to an own-network address.
 */
object OwnNetwork {
    /** An outside host redirected to an address on the own network or this phone. */
    class Refused : IOException("redirect to own network")

    // HttpURLConnection follows five redirects on its own; the same limit is kept now that they are followed here.
    private const val MAX_HOPS = 5
    private val REDIRECTS = setOf(300, 301, 302, 303, 307, 308)
    // Full-width and ideographic dots, which a lenient parser reads as "." in an address.
    private val DOT_LOOKALIKES = Regex("[。．｡]")

    /**
     * True for a local literal or a local-looking name and, when [resolve] is set, for a name that answers with a local
     * address. Behind a proxy [resolve] stays off: a lookup here would reach past it, so only the literal host counts.
     * A failed lookup is not a policy matter: the connection itself fails with an ordinary network error. Fake answers
     * from VPN apps (198.18.0.0/15) are not local addresses.
     */
    fun isOwn(host: String?, resolve: Boolean): Boolean {
        val h = host?.replace(DOT_LOOKALIKES, ".")?.trim().orEmpty()
        if (h.isEmpty()) return false
        if (LocalHost.isLanHost(h)) return true
        if (!resolve) return false
        return try {
            InetAddress.getAllByName(h).any { LocalHost.isLanHost(it.hostAddress) }
        } catch (_: Exception) {
            false
        }
    }

    /** A web link whose own host is on the own network: what an outside feed must not hand to the downloader. */
    fun isOwnLink(link: String, resolve: Boolean): Boolean = try {
        isOwn(URL(link).host, resolve)
    } catch (_: Exception) {
        false
    }

    /**
     * Opens [start] and follows redirects by hand, so every hop can be judged. Returns the connection that holds the final
     * answer, which the caller reads and disconnects. Only the User-Agent goes out, so no cookie or login of one host ever
     * reaches the next. Like HttpURLConnection itself, a hop that changes between http and https is not followed: the
     * caller sees the 3xx answer. Throws [Refused] for the outside-to-own-network case and IOException past five hops.
     */
    fun open(start: String, proxy: Proxy?, timeoutMs: Int): HttpURLConnection {
        var url = URL(start)
        val resolve = proxy == null
        var own = isOwn(url.host, resolve)
        var hops = 0
        while (true) {
            val conn = (if (proxy != null) url.openConnection(proxy) else url.openConnection()) as HttpURLConnection
            try {
                conn.connectTimeout = timeoutMs
                conn.readTimeout = timeoutMs
                conn.instanceFollowRedirects = false
                conn.setRequestProperty("User-Agent", "Maglev")
                if (conn.responseCode !in REDIRECTS) return conn
                val next = conn.getHeaderField("Location")?.let { URL(url, it) }
                if (next == null || !next.protocol.equals(url.protocol, ignoreCase = true)) return conn
                if (++hops > MAX_HOPS) throw IOException("too many redirects")
                val nextOwn = isOwn(next.host, resolve)
                if (!own && nextOwn) throw Refused()
                own = nextOwn
                conn.disconnect()
                url = next
            } catch (e: Throwable) {
                conn.disconnect()
                throw e
            }
        }
    }
}
