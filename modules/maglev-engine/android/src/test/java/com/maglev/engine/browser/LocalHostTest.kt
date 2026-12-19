package com.maglev.engine.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalHostTest {
    private fun lan(h: String?) = LocalHost.isLanHost(h)

    @Test fun privateAndLoopbackV4() {
        for (h in listOf("127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.1.1", "100.64.0.1", "0.0.0.0")) {
            assertTrue(h, lan(h))
        }
    }

    @Test fun publicV4() {
        for (h in listOf("8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "100.63.0.1", "100.128.0.1", "93.184.216.34")) {
            assertFalse(h, lan(h))
        }
    }

    @Test fun shortAndNumericIpForms() {
        assertTrue(lan("127.1"))
        assertTrue(lan("2130706433"))
        assertTrue(lan("0x7f.0.0.1"))
        assertTrue(lan("0177.0.0.1"))
        assertFalse(lan("134744072"))
    }

    @Test fun ipv6Forms() {
        assertTrue(lan("[::1]"))
        assertTrue(lan("::"))
        assertTrue(lan("[fe80::1]"))
        assertTrue(lan("[fd00::1234]"))
        assertTrue(lan("[::ffff:192.168.1.1]"))
        assertTrue(lan("[64:ff9b::c0a8:101]"))
        assertFalse(lan("[2606:4700:4700::1111]"))
        assertFalse(lan("[::ffff:8.8.8.8]"))
    }

    @Test fun lanNames() {
        for (h in listOf("localhost", "LOCALHOST", "a.localhost", "printer.local", "nas", "router.lan", "x.home.arpa", "box.localdomain")) {
            assertTrue(h, lan(h))
        }
    }

    @Test fun publicNames() {
        for (h in listOf("example.com", "a.b.example.org", "sub.example.co.uk")) assertFalse(h, lan(h))
    }

    @Test fun trailingDotAndEmpty() {
        assertTrue(lan("localhost."))
        assertFalse(lan(""))
        assertFalse(lan(null))
    }

    // The stream re-read judges its page with the same rule as feeds and torrent links, before any connection: a frame of an
    // outside page that points at the own network in any written form, or one two URL parsers could read as different
    // hosts, is refused without a request.
    @Test fun streamRefreshFromAnOutsidePageNeverReadsTheOwnNetwork() {
        val frames = listOf(
            "http://127.0.0.1/player", "http://localhost:8080/player", "http://[::1]/player", "http://2130706433/player",
            "http://nas.local/player", "http://192.168.1.1/player", "http://100.64.1.2/player", "http://example.com\\@127.0.0.1/player",
        )
        for (frame in frames) {
            val r = StreamLinkRefresh.resolve(frame, "https://cdn.example.com/a/master.m3u8", "UA", "c=1", "https://8.8.8.8/watch", 1_000)
            assertEquals(frame, "INVALID_SOURCE", r["code"])
        }
    }

    // The home start is decided from the written address only. A public name never counts, even when it answers with a
    // home address at re-read time; literal private addresses, loopback, Tailscale 100.64/10 and local names still do.
    @Test fun homeStartIsDecidedFromTheWrittenAddress() {
        assertFalse(StreamLinkRefresh.startsAtHome("https://localtest.me/watch"))
        assertFalse(StreamLinkRefresh.startsAtHome("https://example.com/watch"))
        assertTrue(StreamLinkRefresh.startsAtHome("http://192.168.1.5/watch"))
        assertTrue(StreamLinkRefresh.startsAtHome("http://127.0.0.1:8096/watch"))
        assertTrue(StreamLinkRefresh.startsAtHome("http://100.64.1.2/watch"))
        assertTrue(StreamLinkRefresh.startsAtHome("http://nas.local/watch"))
        // Tailscale Funnel serves a *.ts.net name publicly, so the name alone is never home (the tailnet address is).
        assertFalse(StreamLinkRefresh.startsAtHome("https://nas.tail1234.ts.net/watch"))
    }

    // A page the user opened at home (a media server, a Tailscale address) may refresh its own streams: the request goes out
    // and fails only as a network error, never as a refused address.
    @Test fun streamRefreshOfAPageAtHomeIsRead() {
        val r = StreamLinkRefresh.resolve("http://127.0.0.1:9/player", "http://127.0.0.1:9/a/master.m3u8", "UA", null, null, 1_000)
        assertEquals("NETWORK", r["code"])
    }
}
