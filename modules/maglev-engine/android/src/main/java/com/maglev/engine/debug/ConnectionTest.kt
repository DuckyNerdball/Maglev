package com.maglev.engine.debug

import android.content.Context
import android.net.Uri
import android.net.http.HttpEngine
import android.net.http.HttpException
import android.net.http.UrlRequest
import android.net.http.UrlResponseInfo
import android.os.Build
import android.os.SystemClock
import android.os.ext.SdkExtensions
import com.maglev.engine.NativeCore
import com.maglev.engine.util.Json
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URI
import java.nio.ByteBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import org.json.JSONObject

/**
 * "Test this download's connection" on a file the browser found, in pull request builds only. It sends one request for
 * that file four ways, with the headers and the cookie a download of it sends: Maglev's own downloader over HTTP/1.1
 * and offering HTTP/2 (Rust, http_dl/driver/conn_test.rs), OkHttp over HTTP/1.1, and Android's HttpEngine (Android 14
 * and later). Some sites refuse Maglev's downloader and serve the browser; whether they serve OkHttp or HttpEngine
 * decides how a fallback through Android's own network stack is built (handbook/designs/network-relay.md).
 *
 * The app gets each answer's status, protocol, server, whether a Cloudflare block page came back, and which headers were
 * sent. Header values (the cookie above all) stay in this class. Every client sends exactly one request: none follows
 * a redirect, and none reads more than the first 64 KB.
 */
object ConnectionTest {
    private const val FIRST_BYTES = 64 * 1024
    private const val TRY_SECONDS = 20L

    fun run(context: Context, url: String, optionsJson: String): Map<String, Any?> {
        if (!PrDebugHooks.enabled(context)) return Json.failure("INVALID_STATE", "Only pull request builds have the connection test")
        if (!NativeCore.loaded) return Json.failure("ENGINE_UNAVAILABLE", "The downloader didn't start")
        val rust = try {
            JSONObject(NativeCore.nativeTestConnection(url, optionsJson, 90_000))
        } catch (t: Throwable) {
            return Json.failure("INTERNAL", t.message ?: "The test failed")
        }
        if (!rust.optBoolean("ok")) {
            return Json.failure(rust.optString("code", "INTERNAL"), rust.optString("message", "The test failed"))
        }
        val target = rust.optString("url", url)
        val headers = ArrayList<Pair<String, String>>()
        rust.optJSONArray("headers")?.let { arr ->
            for (i in 0 until arr.length()) {
                val pair = arr.optJSONArray(i) ?: continue
                headers.add(pair.optString(0) to pair.optString(1))
            }
        }
        val proxy = rust.optString("proxy").takeIf { !rust.isNull("proxy") && it.isNotBlank() }
        // Headers Rust's client refused to send: Kotlin's clients don't get them either, so all four send the same.
        val rustUnsent = ArrayList<String>()
        rust.optJSONArray("unsent")?.let { arr -> for (i in 0 until arr.length()) rustUnsent.add(arr.optString(i)) }
        val answers = ArrayList<Map<String, Any?>>()
        rust.optJSONArray("results")?.let { arr ->
            for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { answers.add(fromRust(it)) }
        }
        answers.add(viaOkHttp(target, headers, proxy, rustUnsent))
        if (proxy != null) {
            answers.add(skipped("platform", "A proxy is set, and HttpEngine can't use one"))
        } else if (hasHttpEngine()) {
            answers.add(ViaHttpEngine(context).send(target, headers, rustUnsent))
        } else {
            answers.add(skipped("platform", "This phone has no HttpEngine (Android 14, or 12 and 13 with the S extension at version 7)"))
        }
        val sent = headers.map { it.first.lowercase() }.toSet()
        return mapOf(
            "ok" to true,
            "host" to (Uri.parse(target).host ?: ""),
            "android" to Build.VERSION.SDK_INT,
            "proxy" to (proxy != null),
            "sent" to mapOf(
                "cookie" to ("cookie" in sent),
                "referer" to ("referer" in sent),
                "origin" to ("origin" in sent),
                "userAgent" to ("user-agent" in sent),
            ),
            "answers" to answers,
        )
    }

    private fun fromRust(o: JSONObject): Map<String, Any?> = mapOf(
        "client" to o.optString("client"),
        "status" to (if (o.isNull("status")) null else o.optInt("status")),
        "protocol" to o.optStringOrNull("protocol"),
        "server" to o.optStringOrNull("server"),
        "cfRay" to o.optBoolean("cf_ray"),
        "contentType" to o.optStringOrNull("content_type"),
        "locationHost" to o.optStringOrNull("location_host"),
        "blockPage" to o.optBoolean("block_page"),
        "refused" to o.optBoolean("refused"),
        "bytes" to o.optLong("bytes"),
        "ms" to o.optLong("ms"),
        "error" to o.optStringOrNull("error"),
        "skipped" to null,
        "unsent" to (o.optJSONArray("unsent")?.let { arr -> (0 until arr.length()).map { arr.optString(it) } } ?: emptyList<String>()),
    )

    /**
     * HttpEngine is in Android 14 and later, and in Android 12 and 13 once a system update brings the S extension to
     * version 7, as the relay design uses it.
     */
    private fun hasHttpEngine(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SdkExtensions.getExtensionVersion(Build.VERSION_CODES.S) >= 7)

    /**
     * Adds each header with `add`. A client that refuses a header (an IllegalArgumentException for a character it won't
     * send) leaves it out and names it in `unsent`; the exception's text is dropped, because it quotes the value.
     */
    private fun addHeaders(headers: List<Pair<String, String>>, unsent: MutableList<String>, add: (String, String) -> Unit) {
        for ((k, v) in headers) {
            try {
                add(k, v)
            } catch (_: IllegalArgumentException) {
                unsent.add(k)
            }
        }
    }

    private fun JSONObject.optStringOrNull(key: String): String? = if (isNull(key)) null else optString(key).ifEmpty { null }

    private fun skipped(client: String, why: String): Map<String, Any?> = Answer(client).also { it.skipped = why }.toMap()

    /** The download proxy as Java's, or null when it needs a password: OkHttp can't send SOCKS credentials per client. */
    private fun javaProxy(proxy: String?): Proxy? {
        if (proxy == null) return Proxy.NO_PROXY
        val u = try {
            URI(proxy)
        } catch (_: Exception) {
            return null
        }
        if (!u.userInfo.isNullOrEmpty() || u.host.isNullOrEmpty()) return null
        val socks = u.scheme?.lowercase()?.startsWith("socks") == true
        val port = if (u.port > 0) u.port else if (socks) 1080 else 8080
        // Unresolved, so the proxy looks the name up, as Rust's socks5h does.
        val address = InetSocketAddress.createUnresolved(u.host, port)
        return Proxy(if (socks) Proxy.Type.SOCKS else Proxy.Type.HTTP, address)
    }

    private fun viaOkHttp(url: String, headers: List<Pair<String, String>>, proxy: String?, rustUnsent: List<String>): Map<String, Any?> {
        val p = javaProxy(proxy) ?: return skipped("okhttp", "The proxy needs a password, which OkHttp can't send")
        val a = Answer("okhttp")
        a.unsent.addAll(rustUnsent)
        val start = SystemClock.elapsedRealtime()
        val client = OkHttpClient.Builder()
            .protocols(listOf(Protocol.HTTP_1_1))
            .followRedirects(false)
            .followSslRedirects(false)
            .proxy(p)
            .connectTimeout(TRY_SECONDS, TimeUnit.SECONDS)
            .readTimeout(TRY_SECONDS, TimeUnit.SECONDS)
            .callTimeout(TRY_SECONDS * 2, TimeUnit.SECONDS)
            .build()
        try {
            val rb = Request.Builder().url(url)
            addHeaders(headers, a.unsent) { k, v -> rb.header(k, v) }
            client.newCall(rb.build()).execute().use { r ->
                a.status = r.code
                a.protocol = r.protocol.toString()
                a.server = r.header("Server")
                a.cfRay = r.header("CF-Ray") != null
                a.contentType = r.header("Content-Type")
                a.retryAfter = r.header("Retry-After") != null
                a.locationHost = r.header("Location")?.let { hostOf(url, it) }
                val body = r.body?.source()?.let { src ->
                    src.request(FIRST_BYTES.toLong())
                    src.buffer.readByteArray(minOf(src.buffer.size, FIRST_BYTES.toLong()))
                } ?: ByteArray(0)
                a.finish(body)
            }
        } catch (e: IOException) {
            a.error = e.javaClass.simpleName + ": " + (e.message ?: "the request failed")
        } catch (_: IllegalArgumentException) {
            // Its text can quote a header or the link: name the kind only.
            a.error = "OkHttp refused the request (IllegalArgumentException)"
        } finally {
            a.ms = SystemClock.elapsedRealtime() - start
            client.dispatcher.executorService.shutdown()
            client.connectionPool.evictAll()
        }
        return a.toMap()
    }

    private fun hostOf(base: String, location: String): String? = try {
        URI(base).resolve(location).host
    } catch (_: Exception) {
        null
    }

    /** One answer, filled in by the client that got it. */
    private class Answer(val client: String) {
        var status: Int? = null
        var protocol: String? = null
        var server: String? = null
        var cfRay = false
        var contentType: String? = null
        var locationHost: String? = null
        var blockPage = false
        var refused = false
        var bytes = 0L
        var ms = 0L
        var error: String? = null
        var skipped: String? = null
        var retryAfter = false
        /** Header names this client didn't send (a value it refuses), never their values. */
        val unsent = ArrayList<String>()

        /** The same two tests Rust makes: `client::refused_by` and `conn_test::block_page`. */
        fun finish(body: ByteArray) {
            bytes = body.size.toLong()
            val s = status ?: return
            val cloudflare = server?.trim().equals("cloudflare", ignoreCase = true)
            val html = contentType?.lowercase()?.contains("text/html") == true
            refused = s == 403 || (s == 503 && cloudflare && html && !retryAfter)
            val text = String(body, Charsets.UTF_8).lowercase()
            blockPage = cloudflare && html && (s >= 400 || ConnectionTest.BLOCK_MARKERS.any { text.contains(it) })
        }

        fun toMap(): Map<String, Any?> = mapOf(
            "client" to client,
            "status" to status,
            "protocol" to protocol,
            "server" to server,
            "cfRay" to cfRay,
            "contentType" to contentType,
            "locationHost" to locationHost,
            "blockPage" to blockPage,
            "refused" to refused,
            "bytes" to bytes,
            "ms" to ms,
            "error" to error,
            "skipped" to skipped,
            "unsent" to unsent.toList(),
        )
    }

    private val BLOCK_MARKERS = listOf("cf-chl", "challenge-platform", "cf-error-details", "attention required! | cloudflare", "<title>just a moment")

    /**
     * Android's own Chromium network stack, the one WebView uses. HTTP/2 and HTTP/3 on, no cookie store, no cache.
     * Made only after `hasHttpEngine`: Android 14, or the S extension at version 7 on Android 12 and 13. Lint can't follow
     * that extension check through the helper, hence the suppression.
     */
    @android.annotation.SuppressLint("NewApi")
    private class ViaHttpEngine(private val context: Context) {
        fun send(url: String, headers: List<Pair<String, String>>, rustUnsent: List<String>): Map<String, Any?> {
            val a = Answer("platform")
            a.unsent.addAll(rustUnsent)
            val start = SystemClock.elapsedRealtime()
            val engine = try {
                HttpEngine.Builder(context).setEnableHttp2(true).setEnableQuic(true).build()
            } catch (t: Throwable) {
                a.error = "HttpEngine didn't start: " + (t.message ?: t.javaClass.simpleName)
                return a.toMap()
            }
            val executor = Executors.newSingleThreadExecutor()
            val done = CountDownLatch(1)
            val body = ByteArrayOutputStream()
            fun take(info: UrlResponseInfo) {
                a.status = info.httpStatusCode
                a.protocol = info.negotiatedProtocol.ifEmpty { null }
                val h = info.headers.asMap.entries.associate { it.key.lowercase() to it.value }
                a.server = h["server"]?.firstOrNull()
                a.cfRay = h.containsKey("cf-ray")
                a.contentType = h["content-type"]?.firstOrNull()
                a.retryAfter = h.containsKey("retry-after")
            }
            val callback = object : UrlRequest.Callback {
                override fun onRedirectReceived(request: UrlRequest, info: UrlResponseInfo, newLocationUrl: String) {
                    take(info)
                    a.locationHost = hostOf(url, newLocationUrl)
                    request.cancel()
                }

                override fun onResponseStarted(request: UrlRequest, info: UrlResponseInfo) {
                    take(info)
                    request.read(ByteBuffer.allocateDirect(16 * 1024))
                }

                override fun onReadCompleted(request: UrlRequest, info: UrlResponseInfo, byteBuffer: ByteBuffer) {
                    byteBuffer.flip()
                    val chunk = ByteArray(byteBuffer.remaining())
                    byteBuffer.get(chunk)
                    body.write(chunk)
                    if (body.size() >= FIRST_BYTES) {
                        request.cancel()
                    } else {
                        byteBuffer.clear()
                        request.read(byteBuffer)
                    }
                }

                override fun onSucceeded(request: UrlRequest, info: UrlResponseInfo) {
                    done.countDown()
                }

                override fun onFailed(request: UrlRequest, info: UrlResponseInfo?, error: HttpException) {
                    if (info != null) take(info)
                    a.error = error.javaClass.simpleName + ": " + (error.message ?: "the request failed")
                    done.countDown()
                }

                override fun onCanceled(request: UrlRequest, info: UrlResponseInfo?) {
                    done.countDown()
                }
            }
            val request = try {
                val builder = engine.newUrlRequestBuilder(url, executor, callback).setHttpMethod("GET")
                addHeaders(headers, a.unsent) { k, v -> builder.addHeader(k, v) }
                builder.build()
            } catch (_: IllegalArgumentException) {
                // Its text can quote a header or the link: name the kind only.
                a.error = "HttpEngine refused the request (IllegalArgumentException)"
                executor.shutdown()
                try {
                    engine.shutdown()
                } catch (_: IllegalStateException) {
                    // Nothing started, so nothing holds it; this only guards the call.
                }
                return a.toMap()
            }
            request.start()
            if (!done.await(TRY_SECONDS * 2, TimeUnit.SECONDS)) {
                request.cancel()
                a.error = "no answer in 40 seconds"
            }
            a.ms = SystemClock.elapsedRealtime() - start
            val bytes = body.toByteArray()
            a.finish(bytes.copyOf(minOf(bytes.size, FIRST_BYTES)))
            executor.shutdown()
            try {
                engine.shutdown()
            } catch (_: IllegalStateException) {
                // A request still running keeps the engine; it goes with the executor.
            }
            return a.toMap()
        }
    }
}
