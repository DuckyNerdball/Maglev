package com.maglev.engine.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.ByteArrayInputStream
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class BlocklistTest {
    private fun line(s: String) = BlocklistParser.parseLine(s)

    @Test fun hostsLineWithZeroAddress() = assertEquals(listOf("ads.example.com"), line("0.0.0.0 ads.example.com"))
    @Test fun hostsLineWithLoopbackAddress() = assertEquals(listOf("track.example.net"), line("127.0.0.1   track.example.net"))
    @Test fun hostsLineWithTrailingComment() = assertEquals(listOf("ads.example.com"), line("0.0.0.0 ads.example.com # tracker"))
    @Test fun hostsLineWithSeveralNames() = assertEquals(listOf("a.example.com", "b.example.com"), line("0.0.0.0 a.example.com b.example.com"))
    @Test fun hostsLineWithOtherAddressIsIgnored() = assertEquals(emptyList<String>(), line("192.168.1.1 router.example.com"))
    @Test fun hostsLineIsLowercased() = assertEquals(listOf("ads.example.com"), line("0.0.0.0 ADS.Example.COM"))

    @Test fun adblockDomainRule() = assertEquals(listOf("ads.example.com"), line("||ads.example.com^"))
    @Test fun adblockRuleWithOptionsIsIgnored() = assertEquals(emptyList<String>(), line("||ads.example.com^\$third-party"))
    @Test fun adblockRuleWithPathIsIgnored() = assertEquals(emptyList<String>(), line("||example.com/ads/banner.js^"))
    @Test fun adblockRuleWithoutCaretIsIgnored() = assertEquals(emptyList<String>(), line("||example.com"))
    @Test fun adblockRuleWithWildcardIsIgnored() = assertEquals(emptyList<String>(), line("||ads*.example.com^"))
    @Test fun adblockExceptionIsIgnored() = assertEquals(emptyList<String>(), line("@@||ads.example.com^"))
    @Test fun cosmeticRuleIsIgnored() = assertEquals(emptyList<String>(), line("example.com##.ad-banner"))
    @Test fun cosmeticExceptionIsIgnored() = assertEquals(emptyList<String>(), line("example.com#@#.ad-banner"))
    @Test fun adblockCommentAndHeaderAreIgnored() {
        assertEquals(emptyList<String>(), line("! Title: some list"))
        assertEquals(emptyList<String>(), line("[Adblock Plus 2.0]"))
    }

    @Test fun plainDomainLine() = assertEquals(listOf("ads.example.com"), line("  ads.example.com  "))
    @Test fun plainLineWithTrailingDot() = assertEquals(listOf("ads.example.com"), line("ads.example.com."))
    @Test fun hashCommentsAndBlankLinesAreIgnored() {
        assertEquals(emptyList<String>(), line("# a comment"))
        assertEquals(emptyList<String>(), line("   "))
        assertEquals(emptyList<String>(), line(""))
    }

    @Test fun invalidHostsAreIgnored() {
        assertEquals(emptyList<String>(), line("0.0.0.0 -bad.example.com"))
        assertEquals(emptyList<String>(), line("0.0.0.0 bad_name.example.com"))
        assertEquals(emptyList<String>(), line("0.0.0.0 exa mple"))
        assertEquals(emptyList<String>(), line("0.0.0.0 example..com"))
        assertEquals(emptyList<String>(), line("0.0.0.0 " + "a".repeat(64) + ".com"))
        assertEquals(emptyList<String>(), line("0.0.0.0 " + "a.".repeat(130) + "com"))
        assertEquals(emptyList<String>(), line("example.com/path"))
    }

    @Test fun bareTopLevelNamesAreIgnored() {
        assertEquals(emptyList<String>(), line("com"))
        assertEquals(emptyList<String>(), line("0.0.0.0 com"))
    }

    @Test fun ipAddressesAreNotDomains() {
        assertEquals(emptyList<String>(), line("0.0.0.0 1.2.3.4"))
        assertEquals(emptyList<String>(), line("1.2.3.4"))
    }

    @Test fun localhostTypeNamesAreIgnored() {
        for (n in listOf("localhost", "localhost.localdomain", "local", "broadcasthost", "ip6-localhost", "ip6-allnodes", "my.localhost", "printer.local", "nas.lan", "x.home.arpa", "host.localdomain")) {
            assertEquals("0.0.0.0 $n", emptyList<String>(), line("0.0.0.0 $n"))
        }
        assertEquals(emptyList<String>(), line("127.0.0.1 localhost"))
        assertEquals(emptyList<String>(), line("::1 localhost"))
    }

    @Test fun punycodeLabelsAreValid() = assertEquals(listOf("xn--e1afmkfd.example"), line("0.0.0.0 xn--e1afmkfd.example"))

    @Test fun parseCollectsFromAllFormatsAndDedupes() {
        val text = """
            # hosts
            127.0.0.1 localhost
            0.0.0.0 a.example.com
            0.0.0.0 a.example.com
            ! adblock
            ||b.example.com^
            c.example.com
            example.org##.x
        """.trimIndent()
        assertEquals(setOf("a.example.com", "b.example.com", "c.example.com"), BlocklistParser.parse(text))
    }

    @Test fun parseHandlesWindowsLineEndings() =
        assertEquals(setOf("a.example.com", "b.example.com"), BlocklistParser.parse("0.0.0.0 a.example.com\r\n0.0.0.0 b.example.com\r\n"))

    @Test fun fewerThanOneThousandDomainsIsInvalid() {
        val set = (1 until BlocklistParser.MIN_DOMAINS).map { "d$it.example.com" }.toSet()
        try {
            BlocklistParser.requireEnough(set)
            fail("expected LIST_INVALID")
        } catch (e: BlocklistException) {
            assertEquals("LIST_INVALID", e.code)
            assertEquals("That list doesn't look like a block list.", e.message)
        }
    }

    @Test fun oneThousandDomainsIsEnough() {
        val set = (0 until BlocklistParser.MIN_DOMAINS).map { "d$it.example.com" }.toSet()
        BlocklistParser.requireEnough(set)
    }

    @Test fun readCappedReturnsTextUnderTheCap() =
        assertEquals("hello", BlocklistParser.readCapped(ByteArrayInputStream("hello".toByteArray()), 10))

    @Test fun readCappedAcceptsExactlyTheCap() =
        assertEquals(10, BlocklistParser.readCapped(ByteArrayInputStream(ByteArray(10) { 'a'.code.toByte() }), 10).length)

    @Test fun readCappedRejectsOneByteOver() {
        try {
            BlocklistParser.readCapped(ByteArrayInputStream(ByteArray(11) { 'a'.code.toByte() }), 10)
            fail("expected LIST_TOO_LARGE")
        } catch (e: BlocklistException) {
            assertEquals("LIST_TOO_LARGE", e.code)
        }
    }

    @Test fun onlyHttpsAddressesAreAccepted() {
        assertTrue(BlocklistParser.isHttpsUrl("https://example.com/list.txt"))
        assertTrue(BlocklistParser.isHttpsUrl("HTTPS://example.com/list.txt"))
        assertFalse(BlocklistParser.isHttpsUrl("http://example.com/list.txt"))
        assertFalse(BlocklistParser.isHttpsUrl("ftp://example.com/list.txt"))
        assertFalse(BlocklistParser.isHttpsUrl("https://"))
        assertFalse(BlocklistParser.isHttpsUrl("example.com/list.txt"))
    }

    // ---- matcher ----

    private val set = DomainSet(setOf("ads.com", "tracker.example.net"))

    @Test fun matchesTheDomainItself() = assertTrue(set.matches("ads.com"))
    @Test fun matchesASubdomain() = assertTrue(set.matches("a.b.ads.com"))
    @Test fun matchIsCaseInsensitive() = assertTrue(set.matches("CDN.Ads.COM"))
    @Test fun matchIgnoresTrailingDot() = assertTrue(set.matches("x.ads.com."))
    @Test fun doesNotMatchASiblingWithTheSameSuffixText() = assertFalse(set.matches("notads.com"))
    @Test fun doesNotMatchAParentOfAnEntry() {
        assertFalse(set.matches("example.net"))
        assertFalse(set.matches("net"))
    }
    @Test fun doesNotMatchUnrelatedHosts() = assertFalse(set.matches("example.org"))
    @Test fun nullAndEmptyHostsDoNotMatch() {
        assertFalse(set.matches(null))
        assertFalse(set.matches(""))
    }
    @Test fun emptySetMatchesNothing() = assertFalse(DomainSet.EMPTY.matches("ads.com"))
    @Test fun sizeCountsDomains() = assertEquals(2, set.size)

    // CNAME uncloaking: the answer reader and the host swap.
    private fun name(vararg labels: String): ByteArray =
        labels.flatMap { l -> listOf(l.length.toByte()) + l.toByteArray().toList() }.plus(0.toByte()).toByteArray()

    private fun u16(v: Int) = byteArrayOf((v shr 8).toByte(), v.toByte())

    private fun record(owner: ByteArray, type: Int, ttl: Int, rdata: ByteArray) =
        owner + u16(type) + u16(1) + u16(0) + u16(ttl) + u16(rdata.size) + rdata

    // The question is for type A, as the lookup sends it; a resolver answers it with the whole chain.
    private fun message(answers: List<ByteArray>): ByteArray =
        u16(1) + u16(0x8180) + u16(1) + u16(answers.size) + u16(0) + u16(0) +
            name("metrics", "example", "com") + u16(1) + u16(1) + answers.fold(ByteArray(0)) { a, b -> a + b }

    private val ptr = byteArrayOf(0xc0.toByte(), 12)

    @Test fun cnameChainFollowsTwoHopsInATypeAAnswer() {
        // What a resolver sends for an A query: the two CNAMEs, then the address at the end of the chain.
        val msg = message(listOf(
            record(ptr, 5, 900, name("example", "com", "tracker", "net")),
            record(name("example", "com", "tracker", "net"), 5, 300, name("edge", "cdn", "net")),
            record(name("edge", "cdn", "net"), 1, 60, byteArrayOf(1, 2, 3, 4)),
        ))
        val r = DnsAnswer.cnameChain(msg, "metrics.example.com")!!
        assertEquals(listOf("example.com.tracker.net", "edge.cdn.net"), r.chain)
        assertEquals(300L, r.ttlSeconds)
    }

    @Test fun cnameChainHandlesRecordsOutOfOrder() {
        val msg = message(listOf(
            record(name("edge", "cdn", "net"), 1, 60, byteArrayOf(1, 2, 3, 4)),
            record(name("example", "com", "tracker", "net"), 5, 300, name("edge", "cdn", "net")),
            record(name("edge", "cdn", "net"), 28, 60, ByteArray(16)),
            record(ptr, 5, 900, name("example", "com", "tracker", "net")),
        ))
        assertEquals(listOf("example.com.tracker.net", "edge.cdn.net"), DnsAnswer.cnameChain(msg, "metrics.example.com")!!.chain)
    }

    @Test fun cnameChainEmptyWhenNoCname() {
        val msg = message(listOf(record(ptr, 1, 60, byteArrayOf(1, 2, 3, 4)), record(ptr, 28, 60, ByteArray(16))))
        assertEquals(emptyList<String>(), DnsAnswer.cnameChain(msg, "metrics.example.com")!!.chain)
    }

    @Test fun cnameChainStopsAtLoop() {
        val msg = message(listOf(
            record(byteArrayOf(0xc0.toByte(), 12), 5, 60, name("a", "tracker", "net")),
            record(name("a", "tracker", "net"), 5, 60, name("metrics", "example", "com")),
        ))
        assertEquals(listOf("a.tracker.net"), DnsAnswer.cnameChain(msg, "metrics.example.com")!!.chain)
    }

    @Test fun cnameChainCappedAtEight() {
        val answers = ArrayList<ByteArray>()
        var owner = byteArrayOf(0xc0.toByte(), 12)
        for (i in 1..12) {
            val target = name("h$i", "tracker", "net")
            answers.add(record(owner, 5, 60, target))
            owner = target
        }
        assertEquals(8, DnsAnswer.cnameChain(message(answers), "metrics.example.com")!!.chain.size)
    }

    @Test fun cnameChainRejectsPointerLoop() {
        val bad = message(listOf(record(byteArrayOf(0xc0.toByte(), 12), 5, 60, byteArrayOf(0xc0.toByte(), 0))))
        // The record's data is the last two bytes; make the pointer aim at itself.
        val at = bad.size - 2
        bad[at] = 0xc0.toByte()
        bad[at + 1] = at.toByte()
        assertEquals(null, DnsAnswer.cnameChain(bad, "metrics.example.com"))
    }

    @Test fun cnameChainRejectsTruncatedAnswers() {
        val whole = message(listOf(record(byteArrayOf(0xc0.toByte(), 12), 5, 60, name("a", "tracker", "net"))))
        for (n in 0 until whole.size) assertEquals("length $n", null, DnsAnswer.cnameChain(whole.copyOf(n), "metrics.example.com"))
    }

    @Test fun cnameChainRejectsTruncatedFlag() {
        val msg = message(listOf(record(ptr, 5, 60, name("a", "tracker", "net"))))
        // Set TC (truncation) bit in DNS header flags byte 2.
        msg[2] = (msg[2].toInt() or 0x02).toByte()
        assertEquals(null, DnsAnswer.cnameChain(msg, "metrics.example.com"))
    }

    @Test fun cnameNormalizeHostTrimsWhitespace() {
        assertEquals("metrics.example.com", CnameUncloak.normalizeHost("  Metrics.Example.COM.  "))
        assertTrue(CnameUncloak.eligible("  metrics.example.com  ", "www.example.com"))
        assertFalse(CnameUncloak.eligible("   ", "www.example.com"))
    }

    @Test fun cnameTargetsOnTheSameSiteAreSkipped() {
        assertEquals(listOf("x.tracker.net"), CnameUncloak.foreignTargets("metrics.example.com", listOf("edge.example.com", "x.tracker.net")))
    }

    @Test fun cnameEligibility() {
        assertTrue(CnameUncloak.eligible("metrics.example.com", "www.example.com"))
        assertTrue(CnameUncloak.eligible("www.example.com", "www.example.com"))
        assertFalse(CnameUncloak.eligible("ads.other.net", "www.example.com"))
        assertFalse(CnameUncloak.eligible("localhost", "localhost"))
        assertFalse(CnameUncloak.eligible("192.168.1.5", "192.168.1.5"))
        assertFalse(CnameUncloak.eligible("metrics.example.com", null))
    }

    @Test fun swapHostKeepsPortPathAndQuery() {
        assertEquals("https://a.tracker.net:8443/p/x.js?q=1#h", CnameUncloak.swapHost("https://m.example.com:8443/p/x.js?q=1#h", "a.tracker.net"))
        assertEquals("http://a.tracker.net/", CnameUncloak.swapHost("http://m.example.com/", "a.tracker.net"))
        assertEquals("https://a.tracker.net?x=1", CnameUncloak.swapHost("https://m.example.com?x=1", "a.tracker.net"))
    }

    // ---- non-blocking cache, short-circuit Pending, prefetch, bounded eviction ----

    @Test fun cnameTargetsForMissWaitsOffMainThreadSoATrackerIsBlocked() {
        val executor = Executors.newSingleThreadScheduledExecutor()
        try {
            val started = ArrayList<String>()
            val cache = CnameCache(missWaitMs = 150L, canWaitOnMiss = { true }) { key, pending ->
                synchronized(started) { started.add(key) }
                val delayMs = if (key.startsWith("slow.")) 400L else 20L
                executor.schedule({ pending.answer(true, CnameAnswer(listOf("edge.example.com", "a.tracker.net"), 600)) }, delayMs, TimeUnit.MILLISECONDS)
            }

            // Answered within the wait: the first request already sees the tracker.
            assertEquals(listOf("a.tracker.net"), cache.targetsFor("Metrics.Example.COM."))
            assertEquals(listOf("a.tracker.net"), cache.targetsFor("metrics.example.com"))
            assertEquals(listOf("metrics.example.com"), synchronized(started) { started.toList() })

            // Slower than the wait: empty after the wait, then the cached answer once it lands.
            val t0 = System.nanoTime()
            assertEquals(emptyList<String>(), cache.targetsFor("slow.example.com"))
            assertTrue((System.nanoTime() - t0) / 1_000_000 >= 140)
            Thread.sleep(400)
            assertEquals(listOf("a.tracker.net"), cache.targetsFor("slow.example.com"))
        } finally {
            executor.shutdownNow()
        }
    }

    @Test fun cnameTargetsForJoiningAnOldLookupDoesNotWaitAgain() {
        var now = 1_000_000L
        var canWait = false
        val cache = CnameCache(nowMs = { now }, missWaitMs = 150L, canWaitOnMiss = { canWait }) { _, _ -> }

        assertEquals(emptyList<String>(), cache.targetsFor("metrics.example.com"))
        // The lookup is already 200 ms old, past the 150 ms window: a request joining it returns at once.
        now += 200L
        canWait = true
        val t0 = System.nanoTime()
        assertEquals(emptyList<String>(), cache.targetsFor("metrics.example.com"))
        assertTrue((System.nanoTime() - t0) / 1_000_000 < 100)
        assertEquals(1, cache.inFlightSize())
    }

    @Test fun cnameTargetsForMissOnMainThreadReturnsEmptyAndPopulatesAsync() {
        val started = ArrayList<String>()
        val pendingByKey = HashMap<String, Pending>()
        val cache = CnameCache(missWaitMs = 150L, canWaitOnMiss = { false }) { key, pending ->
            started.add(key)
            pendingByKey[key] = pending
        }

        assertEquals(emptyList<String>(), cache.targetsFor("metrics.example.com"))
        assertEquals(1, cache.inFlightSize())
        pendingByKey["metrics.example.com"]!!.answer(true, CnameAnswer(listOf("a.tracker.net"), 600))
        assertEquals(listOf("a.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(listOf("metrics.example.com"), started)
    }

    @Test fun cnameTargetsForExpiredEntryServesStaleAndRefreshesAsync() {
        var now = 1_000_000L
        val started = ArrayList<String>()
        val pendingList = ArrayList<Pending>()
        val cache = CnameCache(nowMs = { now }) { key, pending ->
            started.add(key)
            pendingList.add(pending)
        }

        assertEquals(emptyList<String>(), cache.targetsFor("metrics.example.com"))
        pendingList[0].answer(true, CnameAnswer(listOf("old.tracker.net"), 300))
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))

        now += 299_999L
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(1, started.size)

        now += 1L
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(2, started.size)

        pendingList[1].answer(false, CnameAnswer(listOf("new.tracker.net"), 300))
        assertEquals(listOf("new.tracker.net"), cache.targetsFor("metrics.example.com"))
    }

    @Test fun cnameTargetsForRefreshFailurePreservesPreviousNonEmptyChain() {
        var now = 1_000_000L
        val pendingList = ArrayList<Pending>()
        val cache = CnameCache(nowMs = { now }) { _, pending -> pendingList.add(pending) }

        assertEquals(emptyList<String>(), cache.targetsFor("metrics.example.com"))
        pendingList[0].answer(true, CnameAnswer(listOf("old.tracker.net"), 300))
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))

        now += 300_000L
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(2, pendingList.size)

        // Both refresh queries fail; keep the previous chain and retry only after FAILURE_TTL_S.
        pendingList[1].answer(true, null)
        pendingList[1].answer(false, null)
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(2, pendingList.size)

        now += CnameUncloak.FAILURE_TTL_S * 1000L - 1L
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(2, pendingList.size)

        now += 1L
        assertEquals(listOf("old.tracker.net"), cache.targetsFor("metrics.example.com"))
        assertEquals(3, pendingList.size)

        pendingList[2].answer(true, CnameAnswer(listOf("fresh.tracker.net"), 300))
        assertEquals(listOf("fresh.tracker.net"), cache.targetsFor("metrics.example.com"))
    }

    @Test fun cnameTargetsForReplacesStaleInFlightEntry() {
        var now = 1_000_000L
        val pendingList = ArrayList<Pending>()
        val cancelled = AtomicInteger(0)
        val cache = CnameCache(nowMs = { now }) { _, pending ->
            pendingList.add(pending)
            pending.setCancel(true) { cancelled.incrementAndGet() }
        }

        assertEquals(emptyList<String>(), cache.targetsFor("stalled.example.com"))
        assertEquals(1, pendingList.size)
        assertEquals(1, cache.inFlightSize())

        now += CnameUncloak.IN_FLIGHT_DEADLINE_MS - 1L
        assertEquals(emptyList<String>(), cache.targetsFor("stalled.example.com"))
        assertEquals(1, pendingList.size)

        now += 1L
        assertEquals(emptyList<String>(), cache.targetsFor("stalled.example.com"))
        assertEquals(2, pendingList.size)
        assertEquals(1, cache.inFlightSize())

        // The replaced lookup was cancelled, and its late callbacks neither remove the newer entry nor write the cache.
        assertEquals(1, cancelled.get())
        pendingList[0].fail()
        assertEquals(1, cache.inFlightSize())

        pendingList[1].answer(true, CnameAnswer(listOf("new.tracker.net"), 300))
        assertEquals(0, cache.inFlightSize())
        assertEquals(listOf("new.tracker.net"), cache.targetsFor("stalled.example.com"))

        // A late NOERROR-empty answer from the replaced lookup cannot overwrite the newer chain.
        pendingList[0].answer(true, CnameAnswer(emptyList(), 0))
        pendingList[0].answer(false, CnameAnswer(emptyList(), 0))
        assertEquals(listOf("new.tracker.net"), cache.targetsFor("stalled.example.com"))
    }

    @Test fun cnameInFlightDropsStaleLookupsPastTheBound() {
        var now = 1_000_000L
        val cache = CnameCache(maxHosts = 3, nowMs = { now }) { _, _ -> }

        for (i in 1..3) cache.targetsFor("h$i.example.com")
        assertEquals(3, cache.inFlightSize())

        // Their callbacks never come; once they pass the deadline a new lookup over the bound drops them.
        now += CnameUncloak.IN_FLIGHT_DEADLINE_MS
        cache.targetsFor("h4.example.com")
        assertEquals(1, cache.inFlightSize())
    }

    @Test fun cnameTargetsForCachesFailureBriefly() {
        var now = 1_000_000L
        val pendingList = ArrayList<Pending>()
        val cache = CnameCache(nowMs = { now }) { _, pending -> pendingList.add(pending) }

        assertEquals(emptyList<String>(), cache.targetsFor("bad.example.com"))
        pendingList[0].answer(true, null)
        pendingList[0].answer(false, null)

        now += CnameUncloak.FAILURE_TTL_S * 1000L - 1L
        assertEquals(emptyList<String>(), cache.targetsFor("bad.example.com"))
        assertEquals(1, pendingList.size)

        now += 1L
        assertEquals(emptyList<String>(), cache.targetsFor("bad.example.com"))
        assertEquals(2, pendingList.size)
    }

    @Test fun cnameTargetsForHandlesStartQueryExceptionWithoutLeakingInFlight() {
        var now = 1_000_000L
        val calls = AtomicInteger(0)
        val cache = CnameCache(nowMs = { now }) { _, _ ->
            calls.incrementAndGet()
            throw RuntimeException("resolver boom")
        }

        assertEquals(emptyList<String>(), cache.targetsFor("err.example.com"))
        assertEquals(0, cache.inFlightSize())
        assertEquals(1, calls.get())
        assertEquals(emptyList<String>(), cache.targetsFor("err.example.com"))
        assertEquals(1, calls.get())

        now += CnameUncloak.FAILURE_TTL_S * 1000L
        assertEquals(emptyList<String>(), cache.targetsFor("err.example.com"))
        assertEquals(2, calls.get())
    }

    @Test fun cnameTargetsForColdMissOnMainThreadDoesNotWaitForSlowResolver() {
        val executor = Executors.newSingleThreadScheduledExecutor()
        try {
            val allReturned = CountDownLatch(1)
            val resolverDone = CountDownLatch(20)
            val finishedBeforeReturn = AtomicInteger(0)
            // missWaitMs = 0 stands for the main thread, which never waits (off it the app waits up to WAIT_MS).
            val cache = CnameCache(missWaitMs = 0L) { key, pending ->
                executor.schedule({
                    if (key.startsWith("sub-") && allReturned.count > 0L) {
                        finishedBeforeReturn.incrementAndGet()
                    }
                    pending.answer(true, CnameAnswer(listOf("t.tracker.net"), 600))
                    if (key.startsWith("sub-")) resolverDone.countDown()
                }, 120, TimeUnit.MILLISECONDS)
            }

            // Warm up classes before measuring miss latency.
            assertEquals(emptyList<String>(), cache.targetsFor("warmup.example.com"))

            val samplesNs = ArrayList<Long>(20)
            for (i in 0 until 20) {
                val start = System.nanoTime()
                val res = cache.targetsFor("sub-$i.example.com")
                samplesNs.add(System.nanoTime() - start)
                assertEquals(emptyList<String>(), res)
            }
            allReturned.countDown()
            samplesNs.sort()
            val p95Ms = samplesNs[18] / 1_000_000.0
            assertTrue("expected non-blocking p95 far below 120ms resolver delay, got ${p95Ms}ms", p95Ms < 50.0)
            assertTrue("expected slow resolver callbacks to finish", resolverDone.await(5, TimeUnit.SECONDS))
            assertEquals("expected resolver to finish after targetsFor returned", 0, finishedBeforeReturn.get())
        } finally {
            executor.shutdownNow()
        }
    }

    @Test fun cnamePendingCompletesOnFirstValidAAnswerAndCancelsAAAA() {
        val future = CompletableFuture<List<String>?>()
        val finishes = ArrayList<Pair<List<String>?, Long>>()
        var aCancelled = 0
        var aaaaCancelled = 0
        val pending = Pending("metrics.example.com", future) { chain, ttl -> finishes.add(chain to ttl) }
        pending.setCancel(true) { aCancelled++ }
        pending.setCancel(false) { aaaaCancelled++ }

        pending.answer(true, CnameAnswer(listOf("t.net"), 300))
        assertTrue(future.isDone)
        assertEquals(listOf("t.net"), future.get())
        assertEquals(0, aCancelled)
        assertEquals(1, aaaaCancelled)
        assertEquals(listOf<Pair<List<String>?, Long>>(listOf("t.net") to 300L), finishes)

        pending.answer(false, CnameAnswer(listOf("other.net"), 60))
        assertEquals(1, finishes.size)
    }

    @Test fun cnamePendingCompletesOnFirstValidAAAAAnswerAndCancelsA() {
        val future = CompletableFuture<List<String>?>()
        val finishes = ArrayList<Pair<List<String>?, Long>>()
        var aCancelled = 0
        var aaaaCancelled = 0
        val pending = Pending("metrics.example.com", future) { chain, ttl -> finishes.add(chain to ttl) }
        pending.setCancel(true) { aCancelled++ }
        pending.setCancel(false) { aaaaCancelled++ }

        pending.answer(false, CnameAnswer(listOf("v6.tracker.net"), 450))
        assertTrue(future.isDone)
        assertEquals(listOf("v6.tracker.net"), future.get())
        assertEquals(1, aCancelled)
        assertEquals(0, aaaaCancelled)
        assertEquals(listOf<Pair<List<String>?, Long>>(listOf("v6.tracker.net") to 450L), finishes)
    }

    @Test fun cnamePendingWaitsForOtherQueryWhenFirstAnswerIsEmpty() {
        val future = CompletableFuture<List<String>?>()
        val finishes = ArrayList<Pair<List<String>?, Long>>()
        var aaaaCancelled = 0
        val pending = Pending("plain.example.com", future) { chain, ttl -> finishes.add(chain to ttl) }
        pending.setCancel(false) { aaaaCancelled++ }

        pending.answer(true, CnameAnswer(emptyList(), 0))
        assertFalse(future.isDone)
        assertEquals(0, aaaaCancelled)
        assertEquals(0, finishes.size)

        pending.answer(false, CnameAnswer(listOf("v6.tracker.net"), 300))
        assertTrue(future.isDone)
        assertEquals(listOf("v6.tracker.net"), future.get())
        assertEquals(0, aaaaCancelled)
        assertEquals(listOf<Pair<List<String>?, Long>>(listOf("v6.tracker.net") to 300L), finishes)
    }

    @Test fun cnamePendingCompletesEmptyWhenBothAnswersAreEmpty() {
        val future = CompletableFuture<List<String>?>()
        val finishes = ArrayList<Pair<List<String>?, Long>>()
        val pending = Pending("plain.example.com", future) { chain, ttl -> finishes.add(chain to ttl) }

        pending.answer(true, CnameAnswer(emptyList(), 0))
        assertFalse(future.isDone)
        pending.answer(false, CnameAnswer(emptyList(), 0))
        assertTrue(future.isDone)
        assertEquals(emptyList<String>(), future.get())
        assertEquals(listOf<Pair<List<String>?, Long>>(emptyList<String>() to 0L), finishes)
    }

    @Test fun cnamePendingCompletesFutureWhenOnFinishThrows() {
        val answerFuture = CompletableFuture<List<String>?>()
        val answerPending = Pending("boom.example.com", answerFuture) { _, _ -> throw RuntimeException("finish boom") }
        try {
            answerPending.answer(true, CnameAnswer(listOf("t.net"), 300))
            fail("expected exception from onFinish")
        } catch (_: RuntimeException) {
        }
        assertTrue(answerFuture.isDone)
        assertEquals(listOf("t.net"), answerFuture.get())

        val failFuture = CompletableFuture<List<String>?>()
        val failPending = Pending("boom2.example.com", failFuture) { _, _ -> throw RuntimeException("fail boom") }
        try {
            failPending.fail()
            fail("expected exception from onFinish")
        } catch (_: RuntimeException) {
        }
        assertTrue(failFuture.isDone)
        assertEquals(null, failFuture.get())
    }

    @Test fun cnamePendingWaitsForAAAAWhenAFails() {
        val future = CompletableFuture<List<String>?>()
        val finishes = ArrayList<Pair<List<String>?, Long>>()
        var aCancelled = 0
        var aaaaCancelled = 0
        val pending = Pending("v6only.example.com", future) { chain, ttl -> finishes.add(chain to ttl) }
        pending.setCancel(true) { aCancelled++ }
        pending.setCancel(false) { aaaaCancelled++ }

        pending.answer(true, null)
        assertFalse(future.isDone)
        assertEquals(0, finishes.size)
        assertEquals(0, aCancelled)
        assertEquals(0, aaaaCancelled)

        pending.answer(false, CnameAnswer(listOf("v6.tracker.net"), 600))
        assertTrue(future.isDone)
        assertEquals(listOf("v6.tracker.net"), future.get())
        assertEquals(0, aCancelled)
        assertEquals(0, aaaaCancelled)
        assertEquals(listOf<Pair<List<String>?, Long>>(listOf("v6.tracker.net") to 600L), finishes)
    }

    @Test fun cnamePendingFailsOnlyAfterBothQueriesFail() {
        val future = CompletableFuture<List<String>?>()
        val finishes = ArrayList<Pair<List<String>?, Long>>()
        val pending = Pending("broken.example.com", future) { chain, ttl -> finishes.add(chain to ttl) }

        pending.answer(true, null)
        assertFalse(future.isDone)
        pending.answer(false, null)
        assertTrue(future.isDone)
        assertEquals(null, future.get())
        assertEquals(listOf<Pair<List<String>?, Long>>(null to 0L), finishes)
    }

    @Test fun cnamePendingCancelsLateRegisteredRemainingSignal() {
        val future = CompletableFuture<List<String>?>()
        var aCancelled = 0
        val pending = Pending("race.example.com", future) { _, _ -> }

        pending.answer(false, CnameAnswer(listOf("fast.tracker.net"), 300))
        assertTrue(future.isDone)
        pending.setCancel(true) { aCancelled++ }
        assertEquals(1, aCancelled)
    }

    @Test fun cnameCacheEvictsExpiredThenLeastRecentlyUsedAtBound() {
        var now = 1_000_000L
        val cache = CnameCache(maxHosts = 3, maxSites = 2, maxHostsPerSite = 2, nowMs = { now }) { _, _ -> }

        cache.remember("a.example.com", listOf("t1.net"), 300)
        now += 100_000L
        cache.remember("b.example.com", listOf("t2.net"), 600)
        cache.remember("c.example.com", listOf("t3.net"), 600)
        assertEquals(3, cache.cacheSize())

        // Advance past a's TTL while b and c are still valid; inserting d drops expired a first.
        now += 200_000L
        cache.remember("d.example.com", listOf("t4.net"), 600)
        assertEquals(3, cache.cacheSize())
        assertFalse(cache.hasCached("a.example.com"))
        assertTrue(cache.hasCached("b.example.com"))
        assertTrue(cache.hasCached("c.example.com"))
        assertTrue(cache.hasCached("d.example.com"))

        // Read c and d so b is least recently used; inserting e evicts b.
        assertEquals(listOf("t3.net"), cache.targetsFor("c.example.com"))
        assertEquals(listOf("t4.net"), cache.targetsFor("d.example.com"))
        cache.remember("e.example.com", listOf("t5.net"), 600)
        assertEquals(3, cache.cacheSize())
        assertFalse(cache.hasCached("b.example.com"))
        assertTrue(cache.hasCached("c.example.com"))
        assertTrue(cache.hasCached("d.example.com"))
        assertTrue(cache.hasCached("e.example.com"))
    }

    @Test fun cnameSeenEvictsLeastRecentlyUsedSitesAndHostsAtBound() {
        val cache = CnameCache(maxHosts = 10, maxSites = 2, maxHostsPerSite = 2) { _, _ -> }

        cache.noteHost("h1.s1.com", "www.s1.com")
        cache.noteHost("h2.s1.com", "www.s1.com")
        cache.noteHost("h3.s1.com", "www.s1.com")
        assertEquals(listOf("h2.s1.com", "h3.s1.com"), cache.hostsForSite("s1.com"))

        cache.noteHost("h1.s2.com", "www.s2.com")
        assertEquals(2, cache.seenSize())
        // Touch s1 so s2 becomes least recently used.
        cache.noteHost("h2.s1.com", "www.s1.com")
        cache.noteHost("h1.s3.com", "www.s3.com")

        assertEquals(2, cache.seenSize())
        assertTrue(cache.hasSite("s1.com"))
        assertFalse(cache.hasSite("s2.com"))
        assertTrue(cache.hasSite("s3.com"))
    }

    @Test fun cnamePrefetchWarmsNormalizedPageHostAndRememberedHosts() {
        val started = ArrayList<String>()
        val cache = CnameCache { key, _ -> started.add(key) }

        cache.prefetch("WWW.Example.COM.")
        assertEquals(listOf("www.example.com"), started)

        // Ineligible page hosts are not looked up.
        started.clear()
        cache.prefetch("localhost")
        cache.prefetch("192.168.1.5")
        assertEquals(emptyList<String>(), started)

        // Once the page host is cached, prefetch skips it and warms remembered uncached hosts.
        cache.remember("www.example.com", emptyList(), 600)
        cache.noteHost("metrics.example.com", "www.example.com")
        cache.noteHost("www.example.com", "www.example.com")
        cache.prefetch("WWW.Example.COM.")
        assertEquals(listOf("metrics.example.com"), started)
    }
}
