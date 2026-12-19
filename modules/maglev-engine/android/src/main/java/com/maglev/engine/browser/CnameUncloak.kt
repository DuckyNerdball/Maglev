package com.maglev.engine.browser

import android.content.Context
import android.net.ConnectivityManager
import android.net.DnsResolver
import android.net.Network
import android.os.Build
import android.os.CancellationSignal
import android.os.Looper
import androidx.annotation.RequiresApi
import java.util.PriorityQueue
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** What a DNS answer says about one name: the CNAME names it points through, in order, and how long that holds. */
class CnameAnswer(val chain: List<String>, val ttlSeconds: Long)

/**
 * A tracker can hide behind a site's own subdomain (`metrics.example.com` is a CNAME for `example.com.tracker.net`);
 * the lists block the target but the page only names the subdomain. This finds the targets so the lists can be asked
 * about them too. The lookup goes through the phone's own resolver (so Private DNS applies). [targetsFor] serves an
 * expired entry at once while it refreshes in the background; on a name with no answer yet it waits up to [WAIT_MS] off
 * the main thread (never on it), so a cloaked tracker is still blocked after a restart. Any failure means "no targets"
 * (the request loads as before).
 */
object CnameUncloak {
    // How long a request off the main thread waits for a name that has no answer yet (the WebView request threads).
    const val WAIT_MS = 150L
    const val MAX_CHAIN = 8
    const val MAX_HOSTS = 2000
    const val MIN_TTL_S = 5 * 60L
    const val MAX_TTL_S = 60 * 60L
    // A failed lookup is remembered briefly, so a broken resolver doesn't re-query on every request.
    internal const val FAILURE_TTL_S = 60L
    // A dropped OS DNS callback must not pin an in-flight entry forever.
    internal const val IN_FLIGHT_DEADLINE_MS = 10_000L
    const val MAX_SITES = 200
    const val MAX_HOSTS_PER_SITE = 20

    private val dnsExecutor: Executor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "maglev-cname-dns").apply { isDaemon = true }
    }

    @Volatile private var connectivity: ConnectivityManager? = null

    private val cache = CnameCache(
        maxHosts = MAX_HOSTS,
        maxSites = MAX_SITES,
        maxHostsPerSite = MAX_HOSTS_PER_SITE,
        missWaitMs = WAIT_MS,
        // Never hold the main thread; the WebView's request threads may wait, so a cloaked tracker is blocked on a miss.
        canWaitOnMiss = { Looper.myLooper() != Looper.getMainLooper() },
    ) { key, pending ->
        val cm = connectivity
        val network = try { cm?.activeNetwork } catch (_: Throwable) { null }
        if (network == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            pending.fail()
        } else {
            query(network, key, pending)
        }
    }

    /** Gives the lookup a way to reach the phone's resolver. Safe to call again. */
    fun init(context: Context) {
        if (connectivity == null) {
            connectivity = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        }
    }

    internal fun normalizeHost(host: String): String = host.trim().lowercase().trimEnd('.')

    /** True when [host] is worth a lookup: a name (not an address, not localhost) on the page's own site. */
    fun eligible(host: String?, page: String?): Boolean {
        if (host.isNullOrEmpty() || page.isNullOrEmpty()) return false
        val h = normalizeHost(host)
        if (h.isEmpty() || h == "localhost" || h.endsWith(".localhost") || h.contains(':') || h.all { it.isDigit() || it == '.' }) return false
        return RegistrableHost.same(h, page)
    }

    /**
     * The cached CNAME targets of [host] that are on another site than [host] itself (an internal CDN name is not a
     * disguise), in chain order. On a cache miss it starts a deduplicated background lookup and, off the main thread,
     * waits up to [WAIT_MS] for it (on the main thread it returns empty at once); on an expired entry it returns the
     * previous targets while refreshing in the background.
     * Always empty on Android before 10. Safe from any thread.
     */
    fun targetsFor(host: String): List<String> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return emptyList()
        return cache.targetsFor(host)
    }

    /**
     * Notes that [host] (on the page's own site) was asked for, so the next visit to the site can look it up before the
     * page asks. Kept in memory only: up to [MAX_SITES] sites with up to [MAX_HOSTS_PER_SITE] names each, least recently
     * used first out.
     */
    fun noteHost(host: String, page: String?) {
        cache.noteHost(host, page)
    }

    /**
     * Starts background lookups for the normalized [page] host (when eligible and uncached or stale) and for the names
     * remembered for [page]'s site whose answer is missing or stale, without waiting. Never throws.
     */
    fun prefetch(page: String?) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || page.isNullOrEmpty()) return
            cache.prefetch(page)
        } catch (_: Throwable) {
        }
    }

    /** The names in [chain] outside [host]'s own site. Pure. */
    fun foreignTargets(host: String, chain: List<String>): List<String> =
        chain.filter { !RegistrableHost.same(it, host) }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun query(network: Network, key: String, pending: Pending) {
        for (type in intArrayOf(DnsResolver.TYPE_A, DnsResolver.TYPE_AAAA)) {
            if (pending.isDone()) return
            val viaA = type == DnsResolver.TYPE_A
            val signal = CancellationSignal()
            if (!pending.setCancel(viaA) { signal.cancel() }) return
            try {
                DnsResolver.getInstance().rawQuery(
                    network, key, DnsResolver.CLASS_IN, type, DnsResolver.FLAG_EMPTY, dnsExecutor, signal,
                    object : DnsResolver.Callback<ByteArray> {
                        override fun onAnswer(answer: ByteArray, rcode: Int) {
                            pending.answer(viaA, if (rcode == 0) DnsAnswer.cnameChain(answer, key) else null)
                        }

                        override fun onError(error: DnsResolver.DnsException) {
                            pending.answer(viaA, null)
                        }
                    },
                )
            } catch (_: Throwable) {
                pending.answer(viaA, null)
            }
        }
    }

    /** [url] with its host swapped for [to], keeping scheme, port and path. Null when [url] has no authority. Pure. */
    fun swapHost(url: String, to: String): String? {
        val start = url.indexOf("://").takeIf { it > 0 }?.plus(3) ?: return null
        var end = url.length
        for (c in "/?#") { val i = url.indexOf(c, start); if (i in start until end) end = i }
        val authority = url.substring(start, end)
        val at = authority.lastIndexOf('@')
        val hostPort = authority.substring(at + 1)
        val port = hostPort.lastIndexOf(':').takeIf { it >= 0 && !hostPort.endsWith("]") }?.let { hostPort.substring(it) } ?: ""
        return url.substring(0, start) + authority.substring(0, at + 1) + to + port + url.substring(end)
    }
}

/**
 * Collects the answers to one name's A and AAAA queries. A resolver answers a CNAME-type query with only the record
 * at the queried name, but an A (or AAAA) query returns the whole chain, so those are what is asked. Both go out at
 * once so an IPv6-only network is not slower; the result completes on the first valid non-empty CNAME chain from either
 * query and cancels the remaining one. If a query returns an empty answer or fails (`parsed == null`), it waits for the
 * other before completing.
 */
internal class Pending(
    val key: String,
    val future: CompletableFuture<List<String>?>,
    private val onFinish: (chain: List<String>?, ttlSeconds: Long) -> Unit,
) {
    private var remaining = 2
    private var ok = false
    private var done = false
    private val chain = LinkedHashSet<String>()
    private var ttl = Long.MAX_VALUE
    private var aDone = false
    private var aaaaDone = false
    private var aCancel: (() -> Unit)? = null
    private var aaaaCancel: (() -> Unit)? = null

    fun isDone(): Boolean = synchronized(this) { done }

    fun setCancel(viaA: Boolean, cancel: () -> Unit): Boolean {
        val invokeNow: Boolean
        val isDoneNow: Boolean
        synchronized(this) {
            if (viaA) {
                aCancel = cancel
                invokeNow = done && !aDone
            } else {
                aaaaCancel = cancel
                invokeNow = done && !aaaaDone
            }
            isDoneNow = done
        }
        if (invokeNow) cancelSafely(cancel)
        return !isDoneNow
    }

    fun answer(viaA: Boolean, parsed: CnameAnswer?) {
        var finish = false
        var cancelOther: (() -> Unit)? = null
        synchronized(this) {
            if (viaA) aDone = true else aaaaDone = true
            if (done) return
            remaining--
            if (parsed != null) {
                ok = true
                chain.addAll(parsed.chain)
                if (parsed.chain.isNotEmpty() && parsed.ttlSeconds > 0) ttl = minOf(ttl, parsed.ttlSeconds)
            }
            if (remaining == 0 || (parsed != null && parsed.chain.isNotEmpty())) {
                done = true
                finish = true
                cancelOther = when {
                    viaA && !aaaaDone -> aaaaCancel
                    !viaA && !aDone -> aCancel
                    else -> null
                }
            }
        }
        if (!finish) return
        cancelOther?.let { cancelSafely(it) }
        val result = if (ok) chain.toList() else null
        try {
            onFinish(result, if (ttl == Long.MAX_VALUE) 0 else ttl)
        } finally {
            future.complete(result)
        }
    }

    fun fail() {
        var cancelA: (() -> Unit)? = null
        var cancelAAAA: (() -> Unit)? = null
        synchronized(this) {
            if (done) return
            done = true
            if (!aDone) cancelA = aCancel
            if (!aaaaDone) cancelAAAA = aaaaCancel
        }
        cancelA?.let { cancelSafely(it) }
        cancelAAAA?.let { cancelSafely(it) }
        try {
            onFinish(null, 0)
        } finally {
            future.complete(null)
        }
    }

    private fun cancelSafely(cancel: () -> Unit) {
        try {
            cancel()
        } catch (_: Throwable) {
        }
    }
}

/**
 * Lock-free cache reads and deduplicated background lookups for [CnameUncloak], backed by [ConcurrentHashMap] with
 * bounded eviction at [maxHosts] and [maxSites]. Separated from `DnsResolver` so JVM unit tests can exercise it
 * directly.
 */
internal class CnameCache(
    private val maxHosts: Int = CnameUncloak.MAX_HOSTS,
    private val maxSites: Int = CnameUncloak.MAX_SITES,
    private val maxHostsPerSite: Int = CnameUncloak.MAX_HOSTS_PER_SITE,
    private val nowMs: () -> Long = { System.currentTimeMillis() },
    private val missWaitMs: Long = 0L,
    private val canWaitOnMiss: () -> Boolean = { false },
    private val startQuery: (key: String, pending: Pending) -> Unit,
) {
    private companion object {
        const val MAX_EVICT_PASSES = 4
    }

    private class Entry(val chain: List<String>, val expiresAt: Long, @Volatile var lastUsed: Long)
    private class SiteEntry(val hosts: LinkedHashSet<String> = LinkedHashSet(), @Volatile var lastUsed: Long = 0L)
    private class InFlight(val future: CompletableFuture<List<String>?>, val startedAtMs: Long) {
        @Volatile var pending: Pending? = null
    }
    private class Candidate(val key: String, val entry: Entry, val seq: Long)

    private val clock = AtomicLong(0L)
    private val cache = ConcurrentHashMap<String, Entry>()
    // Names seen per site, for prefetch. Never written to disk.
    private val seen = ConcurrentHashMap<String, SiteEntry>()
    private val inFlight = ConcurrentHashMap<String, InFlight>()
    private val evictingCache = AtomicBoolean(false)
    private val evictingSeen = AtomicBoolean(false)

    fun targetsFor(host: String): List<String> {
        val key = CnameUncloak.normalizeHost(host)
        val now = nowMs()
        val hit = cache[key]
        if (hit != null) {
            hit.lastUsed = clock.incrementAndGet()
            if (hit.expiresAt <= now) lookup(key)
            return CnameUncloak.foreignTargets(key, hit.chain)
        }
        val pending = lookup(key)
        if (missWaitMs <= 0L || !canWaitOnMiss()) return emptyList()
        // A request that joins an older lookup waits only for what is left of the window, never the whole of it again.
        val waitMs = missWaitMs - (now - pending.startedAtMs)
        if (waitMs <= 0L) return emptyList()
        val chain = try {
            pending.future.get(waitMs, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            null
        } catch (_: Throwable) {
            null
        }
        return if (chain == null) emptyList() else CnameUncloak.foreignTargets(key, chain)
    }

    fun noteHost(host: String, page: String?) {
        if (!CnameUncloak.eligible(host, page)) return
        val h = CnameUncloak.normalizeHost(host)
        val site = RegistrableHost.of(page)
        var stored = false
        while (!stored) {
            val seq = clock.incrementAndGet()
            val entry = seen[site] ?: run {
                val fresh = SiteEntry(lastUsed = seq)
                seen.putIfAbsent(site, fresh) ?: fresh
            }
            synchronized(entry) {
                // Re-check after locking so a concurrent eviction never strands a write in a removed entry.
                if (seen[site] === entry) {
                    entry.lastUsed = seq
                    entry.hosts.remove(h)
                    entry.hosts.add(h)
                    if (entry.hosts.size > maxHostsPerSite) {
                        val it = entry.hosts.iterator()
                        if (it.hasNext()) {
                            it.next()
                            it.remove()
                        }
                    }
                    stored = true
                }
            }
        }
        if (seen.size > maxSites) evictSeen()
    }

    fun prefetch(page: String?) {
        if (page.isNullOrEmpty()) return
        val now = nowMs()
        val pageKey = CnameUncloak.normalizeHost(page)
        if (CnameUncloak.eligible(pageKey, pageKey)) {
            val pageHit = cache[pageKey]
            if (pageHit == null || pageHit.expiresAt <= now) lookup(pageKey)
        }
        val entry = seen[RegistrableHost.of(pageKey)] ?: return
        val names = synchronized(entry) {
            entry.lastUsed = clock.incrementAndGet()
            entry.hosts.toList()
        }
        for (name in names) {
            if (name == pageKey) continue
            val hit = cache[name]
            if (hit == null || hit.expiresAt <= now) lookup(name)
        }
    }

    internal fun remember(key: String, chain: List<String>?, ttlSeconds: Long) {
        val now = nowMs()
        val seq = clock.incrementAndGet()
        if (chain == null) {
            val retryAt = now + CnameUncloak.FAILURE_TTL_S * 1000
            // Keep a known-good chain across transient refresh failures, only setting a short retry window.
            while (true) {
                val existing = cache[key]
                val kept = if (existing != null && existing.chain.isNotEmpty()) existing.chain else emptyList()
                val updated = Entry(kept, retryAt, seq)
                if (existing == null) {
                    if (cache.putIfAbsent(key, updated) == null) break
                } else if (cache.replace(key, existing, updated)) {
                    break
                }
            }
        } else {
            val ttl = ttlSeconds.coerceIn(CnameUncloak.MIN_TTL_S, CnameUncloak.MAX_TTL_S)
            cache[key] = Entry(chain, now + ttl * 1000, seq)
        }
        if (cache.size > maxHosts) evictCache()
    }

    internal fun cacheSize(): Int = cache.size
    internal fun seenSize(): Int = seen.size
    internal fun inFlightSize(): Int = inFlight.size
    internal fun hasCached(host: String): Boolean = cache.containsKey(CnameUncloak.normalizeHost(host))
    internal fun hasSite(site: String): Boolean = seen.containsKey(site)
    internal fun hostsForSite(site: String): List<String> {
        val entry = seen[site] ?: return emptyList()
        return synchronized(entry) { entry.hosts.toList() }
    }

    private fun lookup(key: String): InFlight {
        val now = nowMs()
        while (true) {
            val existing = inFlight[key]
            if (existing != null) {
                if (now - existing.startedAtMs < CnameUncloak.IN_FLIGHT_DEADLINE_MS) {
                    return existing
                }
                // Replace only this stale entry so a dropped OS DNS callback cannot wedge the host permanently.
                // Cancel it too: its late answer must not overwrite what the newer lookup finds.
                if (inFlight.remove(key, existing)) existing.pending?.fail()
            }
            // putIfAbsent, then start: a lookup that finishes at once must not remove its entry before it is added.
            val fresh = InFlight(CompletableFuture(), now)
            if (inFlight.putIfAbsent(key, fresh) == null) {
                if (inFlight.size > maxHosts) sweepInFlight(now)
                startLookup(key, fresh)
                return fresh
            }
        }
    }

    // Lookups whose callback never came are only replaced when their host is asked again; drop the rest past the
    // deadline so the map stays bounded by the hosts really in flight.
    private fun sweepInFlight(now: Long) {
        for (e in inFlight.entries) {
            val stale = e.value
            if (now - stale.startedAtMs >= CnameUncloak.IN_FLIGHT_DEADLINE_MS && inFlight.remove(e.key, stale)) stale.pending?.fail()
        }
    }

    private fun startLookup(key: String, entry: InFlight) {
        entry.future.whenComplete { _, _ -> inFlight.remove(key, entry) }
        // Only the lookup still registered for the key may write the cache; a replaced one is ignored.
        val pending = Pending(key, entry.future) { chain, ttl -> if (inFlight[key] === entry) remember(key, chain, ttl) }
        entry.pending = pending
        try {
            startQuery(key, pending)
        } catch (_: Throwable) {
            pending.fail()
        }
    }

    private fun evictCache() {
        if (!evictingCache.compareAndSet(false, true)) return
        try {
            pruneCache(nowMs())
        } finally {
            evictingCache.set(false)
        }
        if (cache.size > maxHosts && evictingCache.compareAndSet(false, true)) {
            try {
                pruneCache(nowMs())
            } finally {
                evictingCache.set(false)
            }
        }
    }

    private fun pruneCache(initialNow: Long) {
        var pass = 0
        while (cache.size > maxHosts && pass < MAX_EVICT_PASSES) {
            val now = if (pass == 0) initialNow else nowMs()
            pass++
            for (e in cache.entries) {
                if (e.value.expiresAt <= now) {
                    cache.remove(e.key, e.value)
                }
            }
            val excess = cache.size - maxHosts
            if (excess <= 0) return
            // Snapshot lastUsed into Candidate so concurrent reads cannot break PriorityQueue ordering.
            val oldest = PriorityQueue<Candidate>(excess, Comparator { a, b -> b.seq.compareTo(a.seq) })
            for (e in cache.entries) {
                val seq = e.value.lastUsed
                if (oldest.size < excess) {
                    oldest.add(Candidate(e.key, e.value, seq))
                } else {
                    val head = oldest.peek()
                    if (head != null && seq < head.seq) {
                        oldest.poll()
                        oldest.add(Candidate(e.key, e.value, seq))
                    }
                }
            }
            if (oldest.isEmpty()) return
            val victims = oldest.toTypedArray()
            victims.sortBy { it.seq }
            for (v in victims) {
                if (cache.size <= maxHosts) return
                cache.remove(v.key, v.entry)
            }
        }
    }

    private fun evictSeen() {
        if (!evictingSeen.compareAndSet(false, true)) return
        try {
            pruneSeen()
        } finally {
            evictingSeen.set(false)
        }
        if (seen.size > maxSites && evictingSeen.compareAndSet(false, true)) {
            try {
                pruneSeen()
            } finally {
                evictingSeen.set(false)
            }
        }
    }

    private fun pruneSeen() {
        while (seen.size > maxSites) {
            var oldestKey: String? = null
            var oldestEntry: SiteEntry? = null
            var oldestSeq = Long.MAX_VALUE
            for (e in seen.entries) {
                val seq = e.value.lastUsed
                if (seq < oldestSeq) {
                    oldestSeq = seq
                    oldestKey = e.key
                    oldestEntry = e.value
                }
            }
            if (oldestKey == null || oldestEntry == null || !seen.remove(oldestKey, oldestEntry)) break
        }
    }
}

/** A small, bounds-checked reader for the CNAME records of a DNS answer (RFC 1035). Pure, no Android types. */
object DnsAnswer {
    private const val TYPE_CNAME = 5
    private const val CLASS_IN = 1
    private const val MAX_JUMPS = 16

    /**
     * The CNAME chain that starts at [host] in [msg], and the smallest TTL on it, or null when [msg] is not a readable
     * answer. A name with no CNAME gives an empty chain. The chain is capped at [CnameUncloak.MAX_CHAIN] and stops at a
     * loop.
     */
    fun cnameChain(msg: ByteArray, host: String): CnameAnswer? {
        try {
            if (msg.size < 12) return null
            if ((msg[2].toInt() and 0x02) != 0) return null
            val questions = u16(msg, 4)
            val answers = u16(msg, 6)
            var p = 12
            repeat(questions) {
                p = skipName(msg, p) + 4
                if (p > msg.size) return null
            }
            val next = HashMap<String, String>()
            var minTtl = Long.MAX_VALUE
            repeat(answers) {
                val owner = readName(msg, p) ?: return null
                p = skipName(msg, p)
                if (p + 10 > msg.size) return null
                val type = u16(msg, p)
                val cls = u16(msg, p + 2)
                val ttl = u32(msg, p + 4)
                val len = u16(msg, p + 8)
                p += 10
                if (p + len > msg.size) return null
                if (type == TYPE_CNAME && cls == CLASS_IN) {
                    val target = readName(msg, p) ?: return null
                    if (!next.containsKey(owner)) next[owner] = target
                    minTtl = minOf(minTtl, ttl)
                }
                p += len
            }
            val chain = ArrayList<String>()
            var at = CnameUncloak.normalizeHost(host)
            val seen = HashSet<String>().apply { add(at) }
            while (chain.size < CnameUncloak.MAX_CHAIN) {
                val to = next[at] ?: break
                if (!seen.add(to)) break
                chain.add(to)
                at = to
            }
            return CnameAnswer(chain, if (minTtl == Long.MAX_VALUE) 0 else minTtl)
        } catch (_: IndexOutOfBoundsException) {
            return null
        }
    }

    private fun u16(b: ByteArray, i: Int) = ((b[i].toInt() and 0xff) shl 8) or (b[i + 1].toInt() and 0xff)
    private fun u32(b: ByteArray, i: Int) = (u16(b, i).toLong() shl 16) or u16(b, i + 2).toLong()

    /** The offset just after the name that starts at [start]: past a pointer's two bytes, or past the final zero label. */
    private fun skipName(b: ByteArray, start: Int): Int {
        var p = start
        while (true) {
            if (p >= b.size) throw IndexOutOfBoundsException()
            val len = b[p].toInt() and 0xff
            if (len == 0) return p + 1
            if (len and 0xc0 == 0xc0) return p + 2
            p += 1 + len
        }
    }

    /** The lowercased dotted name at [start], following compression pointers at most [MAX_JUMPS] times; null if malformed. */
    private fun readName(b: ByteArray, start: Int): String? {
        val sb = StringBuilder()
        var p = start
        var jumps = 0
        while (true) {
            if (p >= b.size) return null
            val len = b[p].toInt() and 0xff
            if (len == 0) break
            if (len and 0xc0 == 0xc0) {
                if (p + 1 >= b.size || ++jumps > MAX_JUMPS) return null
                p = ((len and 0x3f) shl 8) or (b[p + 1].toInt() and 0xff)
                continue
            }
            if (len > 63 || p + 1 + len > b.size) return null
            if (sb.isNotEmpty()) sb.append('.')
            for (i in 0 until len) sb.append((b[p + 1 + i].toInt() and 0xff).toChar().lowercaseChar())
            if (sb.length > 253) return null
            p += 1 + len
        }
        return sb.toString()
    }
}
