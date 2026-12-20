package com.maglev.engine.videosites

import com.maglev.engine.videosites.signin.Cookie
import com.maglev.engine.videosites.signin.SignInCookies
import com.maglev.engine.videosites.signin.SignInSites
import com.maglev.engine.videosites.signin.SignInSource
import com.maglev.engine.videosites.signin.SignInStore
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.rules.TemporaryFolder
import org.junit.Test

class VideoSitesTest {
    @Test fun onePageSpelledTwoWaysIsOnePage() {
        val watch = VideoWork.PageLink("https://www.youtube.com/watch?v=abc123")
        assertTrue(watch.matches("https://youtu.be/abc123?si=XyZ"))
        assertTrue(watch.matches("https://music.youtube.com/watch?v=abc123&feature=share"))
        assertTrue(watch.matches("https://m.youtube.com/watch?v=abc123&list=PL1&index=3"))
        assertFalse(watch.matches("https://www.youtube.com/watch?v=other"))
        val track = VideoWork.PageLink("https://soundcloud.com/forss/flickermood")
        assertTrue(track.matches("https://soundcloud.com/forss/flickermood?in=forss/sets/soulhack"))
        assertTrue(track.matches("https://soundcloud.com/forss/flickermood/"))
        assertFalse(track.matches("https://soundcloud.com/forss/soulhack"))
        assertFalse(VideoWork.PageLink("https://vimeo.com/1?id=2").matches("https://vimeo.com/1?id=3"))
    }

    @Test fun aFailedOrRemovedDownloadIsNotAlreadyInMaglev() {
        val link = VideoWork.PageLink("https://soundcloud.com/forss/flickermood")
        fun row(state: String, sound: Boolean = true) = mapOf<String, Any?>("page_url" to link.url, "state" to state, "sound" to sound)
        for (state in listOf("finished", "downloading", "paused", "queued", "verifying", "needs_link")) {
            assertTrue(state, PlaylistQueue.copyInMaglev(listOf(row(state)), link, sound = true))
        }
        // Adding the playlist again is how a failed video is got back: it is added anew.
        assertFalse(PlaylistQueue.copyInMaglev(listOf(row("error")), link, sound = true))
        assertFalse(PlaylistQueue.copyInMaglev(listOf(row("gone")), link, sound = true))
        // The other kind (the video of a page whose sound is there) is a new add.
        assertFalse(PlaylistQueue.copyInMaglev(listOf(row("finished", sound = true)), link, sound = false))
    }

    @Test fun anAnonymousYoutubeReadWithTheEngineLeavesOutTheSlowTvClient() {
        val opt = "youtube:player_client=default,-tv_samsung"
        for (url in listOf(
            "https://www.youtube.com/watch?v=abc",
            "https://youtu.be/abc",
            "https://music.youtube.com/watch?v=abc",
            "https://www.youtube.com/shorts/abc",
            "https://www.youtube-nocookie.com/embed/abc",
        )) {
            assertEquals(url, opt, VideoSites.playerClientOption(url, signedIn = false, engine = true))
            // Signed in, or no working engine: yt-dlp's own default list.
            assertNull(url, VideoSites.playerClientOption(url, signedIn = true, engine = true))
            assertNull(url, VideoSites.playerClientOption(url, signedIn = false, engine = false))
        }
        assertNull(VideoSites.playerClientOption("https://vimeo.com/123", signedIn = false, engine = true))
    }

    @Test fun aBrowserCookiesFileIndexesItsDottedDomains() {
        val tab = "\t"
        val text = "# Netscape HTTP Cookie File\n" +
            ".youtube.com${tab}TRUE${tab}/${tab}TRUE${tab}0${tab}SID${tab}x\n" +
            "#HttpOnly_.google.com${tab}TRUE${tab}/${tab}TRUE${tab}0${tab}HSID${tab}y\n" +
            "example.org${tab}FALSE${tab}/${tab}FALSE${tab}0${tab}a${tab}b\n"
        val sites = SignInStore.parseNetscape(text, 0).cookies.mapNotNull { SignInSites.siteOf(it.domain) }.distinct().sorted()
        assertEquals(listOf("example.org", "google.com", "youtube.com"), sites)
        assertEquals("youtube.com", SignInSites.siteOf(".youtube.com"))
    }

    private fun cookie(name: String, value: String, domain: String = ".instagram.com", expires: Long = 4_000_000_000L) =
        Cookie(domain, "/", name, value, expires, secure = true, httpOnly = true)

    @Test fun instagramIsSignedInByItsSessionCookie() {
        assertEquals("sessionid", SignInSites.loginCookieName("instagram.com"))
        assertNull(SignInSites.loginCookieName("vimeo.com"))
        assertTrue(SignInSites.extraUrls("instagram.com").contains("https://i.instagram.com/"))
        assertTrue(SignInCookies.urlsFor("instagram.com", "https://www.instagram.com/reel/abc/").contains("https://i.instagram.com/"))
        assertEquals(setOf("sessionid", "ds_user_id"), SignInSites.authCookieNames("instagram.com"))
        assertTrue(SignInCookies.hasLoginCookie(listOf(cookie("csrftoken", "a"), cookie("sessionid", "abc")), "instagram.com"))
        assertFalse(SignInCookies.hasLoginCookie(listOf(cookie("csrftoken", "a"), cookie("sessionid", "")), "instagram.com"))
        assertFalse(SignInCookies.hasLoginCookie(listOf(cookie("sessionid", "abc", domain = ".example.org")), "instagram.com"))
        assertEquals(true, SignInCookies.signedInDirect(listOf(cookie("sessionid", "abc")), "instagram.com"))
        assertEquals(false, SignInCookies.signedInDirect(listOf(cookie("csrftoken", "a")), "instagram.com"))
        assertNull(SignInCookies.signedInDirect(listOf(cookie("a", "b", domain = ".vimeo.com")), "vimeo.com"))
    }

    @Test fun aRewrittenCookieThatIsNotAnAuthCookieDoesNotCount() {
        // vimeo.com has no known auth cookie names: a bot-check or session-tracker cookie refreshing is not a sign-in.
        val old = cookie("__cf_bm", "one", domain = ".vimeo.com")
        val before = SignInCookies.noteOf(listOf(old))
        assertFalse(SignInCookies.signedInSince(before, listOf(old), "vimeo.com"))
        assertFalse(SignInCookies.signedInSince(before, listOf(old.copy(value = "two")), "vimeo.com"))
        // The note never holds the value itself.
        assertFalse(before.keys.any { it.contains("one") } || before.values.any { it.contains("one") })
        // A site with auth names ignores a rewritten cookie that isn't one of them.
        val csrf = cookie("csrftoken", "a")
        assertFalse(SignInCookies.signedInSince(SignInCookies.noteOf(listOf(csrf)), listOf(csrf.copy(value = "b")), "instagram.com"))
    }

    @Test fun aRewrittenAuthCookieCountsAsANewSignIn() {
        val old = cookie("sessionid", "one")
        val before = SignInCookies.noteOf(listOf(old))
        // Same name, same value: the old session, not a sign-in.
        assertFalse(SignInCookies.signedInSince(before, listOf(old), "instagram.com"))
        assertFalse(SignInCookies.loginCookieChanged(before, listOf(old), "instagram.com"))
        // Same name, new value: the sign-in rewrote it.
        assertTrue(SignInCookies.signedInSince(before, listOf(old.copy(value = "two")), "instagram.com"))
        assertTrue(SignInCookies.loginCookieChanged(before, listOf(old.copy(value = "two")), "instagram.com"))
        assertTrue(SignInCookies.loginCookieChanged(emptyMap(), listOf(old), "instagram.com"))
    }

    @Test fun unsupportedSite() =
        assertEquals(VideoSites.NOT_SUPPORTED, VideoSites.classify("ERROR: Unsupported URL: https://a.test/x").code)

    @Test fun loginNeeded() {
        assertEquals(VideoSites.NEEDS_LOGIN, VideoSites.classify("ERROR: Sign in to confirm you are not a bot").code)
        assertEquals(VideoSites.NEEDS_LOGIN, VideoSites.classify("rate-limit reached or login required").code)
    }

    @Test fun siteBlockingTheReader() {
        val bandcamp = "ERROR: [Bandcamp] explore-be-curious: The extractor is attempting impersonation, but no impersonate target is available. See  https://github.com/yt-dlp/yt-dlp#impersonation  for information on installing the required dependencies"
        assertEquals(VideoSites.BLOCKS_READER, VideoSites.classify(bandcamp).code)
        assertEquals(VideoSites.BLOCKS_READER, VideoSites.classify("ERROR: [Bandcamp] x: Got client challenge webpage response with chrome").code)
        // A page named after impersonators is not a blocked reader, and a removed video stays removed.
        assertEquals(VideoSites.FAILED, VideoSites.classify("ERROR: [Bandcamp] the-impersonators: Unable to download webpage: HTTP Error 500").code)
        assertEquals(VideoSites.VIDEO_UNAVAILABLE, VideoSites.classify("ERROR: [Bandcamp] x: This video is unavailable. The extractor is attempting impersonation").code)
        assertEquals(VideoSites.BLOCKS_READER, VideoSites.classify("ERROR: [generic] x: Got HTTP Error 403 caused by Cloudflare anti-bot challenge; try again with --extractor-args generic:impersonate").code)
        // A warning about impersonation says nothing about this read's error.
        assertEquals(VideoSites.FAILED, VideoSites.classify("WARNING: The extractor is attempting impersonation\nERROR: HTTP Error 500").code)
    }

    @Test fun anythingElseFails() {
        assertEquals(VideoSites.FAILED, VideoSites.classify("HTTP Error 500").code)
        assertEquals(VideoSites.FAILED, VideoSites.classify(null).code)
    }

    @Test fun trimKeepsOnlyWhatTheAppNeeds() {
        val raw = JSONObject(
            """{"title":"T","thumbnail":null,"duration":5,"uploader":"x","description":"long text",
               "formats":[{"format_id":"1","url":"https://a.test/1","ext":"mp4","fragments":[1,2],"height":720}]}""",
        )
        val out = VideoSites.trim(raw)
        assertEquals("T", out.getString("title"))
        assertFalse(out.has("thumbnail"))
        assertEquals("x", out.getString("uploader"))
        // Kept, cut short, for the saved video's description tag.
        assertEquals("long text", out.getString("description"))
        val f = out.getJSONArray("formats").getJSONObject(0)
        assertEquals(720, f.getInt("height"))
        assertFalse(f.has("fragments"))
    }

    // A TikTok format as yt-dlp lists it (yt-dlp issue 9997): the link is signed for the page's `tt_chain_token`.
    private val tiktokLink = "https://v16-webapp-prime.tiktok.com/video/tos/a/o1/?mime_type=video_mp4&expire=1716376898&signature=s&tk=tt_chain_token"
    private val tiktokCookies = "ttwid=1%7Cq%7C1716355292%7C2a; Domain=.tiktok.com; Path=/; Expires=1747459292; " +
        "tt_csrf_token=EtqF-2_to; Domain=.tiktok.com; Path=/; Secure; " +
        "tt_chain_token=\"BSDBkE2h7PtOZhqDhXONEg==\"; Domain=.tiktok.com; Path=/; Secure; Expires=1731907292"

    @Test fun trimLeavesTheCookiesOutButHandsThemOverByLink() {
        val raw = JSONObject().put("title", "T").put(
            "formats",
            org.json.JSONArray().put(JSONObject().put("format_id", "h264_540p").put("url", tiktokLink).put("cookies", tiktokCookies)),
        )
        val got = HashMap<String, String>()
        val out = VideoSites.trim(raw, null, got)
        assertFalse(out.getJSONArray("formats").getJSONObject(0).has("cookies"))
        assertEquals(tiktokCookies, got[tiktokLink])
    }

    @Test fun readCookiesGiveTheLinkHostEveryCookieUnquoted() {
        val c = ReadCookies.parse(tiktokCookies, tiktokLink, 1716355300)
        assertEquals("v16-webapp-prime.tiktok.com", c[0].host)
        assertEquals("ttwid=1%7Cq%7C1716355292%7C2a; tt_csrf_token=EtqF-2_to; tt_chain_token=BSDBkE2h7PtOZhqDhXONEg==", c[0].cookie)
        // A redirect to another TikTok host still gets the site's cookies.
        assertEquals("tiktok.com", c[1].host)
        assertEquals(c[0].cookie, c[1].cookie)
    }

    @Test fun readCookiesDropExpiredSecureOnHttpAndOtherSites() {
        // Past tt_chain_token's expiry: only the other two are left.
        assertEquals("ttwid=1%7Cq%7C1716355292%7C2a; tt_csrf_token=EtqF-2_to", ReadCookies.parse(tiktokCookies, tiktokLink, 1740000000)[0].cookie)
        // Secure cookies never go over plain http.
        assertEquals("ttwid=1%7Cq%7C1716355292%7C2a", ReadCookies.parse(tiktokCookies, tiktokLink.replace("https:", "http:"), 1716355300)[0].cookie)
        // A cookie for another site never goes to this host.
        assertTrue(ReadCookies.parse("a=b; Domain=.other.test; Path=/", tiktokLink, 0).isEmpty())
        // No Domain, or a Domain without its leading dot (a cookie for one host): the link's own host only, no site entry.
        assertEquals(listOf(ReadCookies.HostCookie("v16-webapp-prime.tiktok.com", "a=b")), ReadCookies.parse("a=b; Path=/", tiktokLink, 0))
        assertEquals(
            listOf(ReadCookies.HostCookie("v16-webapp-prime.tiktok.com", "a=b")),
            ReadCookies.parse("a=b; Domain=v16-webapp-prime.tiktok.com; Path=/", tiktokLink, 0),
        )
        // A one-host cookie for a sibling host never reaches this one.
        assertTrue(ReadCookies.parse("a=b; Domain=v19.tiktok.com; Path=/", tiktokLink, 0).isEmpty())
        assertEquals("a\"b\\c", ReadCookies.unquote("\"a\\\"b\\\\c\""))
        assertEquals("x;", ReadCookies.unquote("\"x\\073\""))
    }

    @Test fun readCookiesOnlyKnowTheirOwnAttributes() {
        // The first pair is a cookie whatever its name, and so is any pair that isn't Domain, Path, Expires, Max-Age or
        // Version. HttpOnly and other flags change nothing.
        val c = ReadCookies.parse("Domain=x; Domain=.tiktok.com; HttpOnly; SameSite=Lax; Version=0", tiktokLink, 0)
        assertEquals(ReadCookies.HostCookie("v16-webapp-prime.tiktok.com", "Domain=x; SameSite=Lax"), c[0])
        assertEquals(ReadCookies.HostCookie("tiktok.com", "Domain=x"), c[1])
        // Max-Age wins over Expires; zero removes the cookie.
        assertTrue(ReadCookies.parse("a=b; Max-Age=0; Expires=4102444800", tiktokLink, 100).isEmpty())
        assertEquals("a=b", ReadCookies.parse("a=b; Max-Age=60; Expires=1", tiktokLink, 100)[0].cookie)
        // An attribute is read in yt-dlp's spelling and once per cookie: a cookie called path, or a second Path, is a cookie.
        assertEquals("a=b; path=c; Path=d", ReadCookies.parse("a=b; Path=/; path=c; Path=/x; Path=d", tiktokLink, 0)[0].cookie)
    }

    @Test fun readCookiesOfTwoLinksOnOneHostAreBothSent() {
        ReadCookies.clear()
        val video = "https://v16-webapp-prime.tiktok.com/video/1?tk=a"
        val audio = "https://v16-webapp-prime.tiktok.com/audio/1?tk=a"
        ReadCookies.noteRead(mapOf(video to "a=1; Path=/", audio to "a=2; b=3; Path=/"), 1_000L)
        val opts = linkedMapOf<String, Any?>("from_read" to true, "parts" to mapOf("video" to mapOf("url" to video), "audio" to mapOf("url" to audio)))
        ReadCookies.addTo(opts, video, 2_000L)
        val cookies = (opts["headers"] as Map<*, *>)["Cookies"] as List<*>
        assertEquals(listOf(mapOf("host" to "v16-webapp-prime.tiktok.com", "cookie" to "a=1; b=3")), cookies)
        ReadCookies.clear()
    }

    @Test fun readCookiesReadExpiresAsSecondsOrAsADate() {
        assertEquals(1445412480L, ReadCookies.expiresOf("1445412480"))
        assertEquals(1445412480L, ReadCookies.expiresOf("Wed, 21 Oct 2015 07:28:00 GMT"))
        assertEquals(1445412480L, ReadCookies.expiresOf("Wed, 21-Oct-2015 07:28:00 GMT"))
        assertEquals(1445412480L, ReadCookies.expiresOf("Wed Oct 21 07:28:00 2015"))
        assertEquals(null, ReadCookies.expiresOf("soon"))
        // A cookie whose date has passed is left out; one with a date it can't read lives for the session.
        assertTrue(ReadCookies.parse("a=b; Expires=Wed, 21 Oct 2015 07:28:00 GMT", tiktokLink, 1445412481).isEmpty())
        assertEquals("a=b", ReadCookies.parse("a=b; Expires=soon", tiktokLink, 1445412481)[0].cookie)
    }

    @Test fun readCookiesKeepEveryVideoOfAPlaylistReadAheadOfItsAdds() {
        ReadCookies.clear()
        // 20 videos read one after the other, each listing 15 links (its qualities), before any of them is added.
        val links = (1..20).map { v -> (1..15).map { q -> "https://v16-webapp-prime.tiktok.com/video/$v/$q?tk=tt_chain_token" } }
        for (read in links) assertTrue(ReadCookies.noteRead(read.associateWith { "tt_chain_token=t; Domain=.tiktok.com; Path=/" }, 1_000L))
        for (read in links) for (l in read) assertEquals("tt_chain_token=t", ReadCookies.forLink(l, 2_000L).first().cookie)
        // A read whose formats carried nothing usable keeps nothing, and says so.
        assertFalse(ReadCookies.noteRead(mapOf(tiktokLink to "a=b; Domain=.other.test"), 1_000L))
        ReadCookies.clear()
    }

    @Test fun readCookiesGoFirstIntoTheDownloadOptions() {
        ReadCookies.clear()
        ReadCookies.noteRead(mapOf(tiktokLink to tiktokCookies), 1716355300_000L)
        val opts = linkedMapOf<String, Any?>(
            "from_read" to true,
            "headers" to mapOf("Referer" to "https://www.tiktok.com/@a/video/1", "Cookies" to listOf(mapOf("host" to "tiktok.com", "cookie" to "mine=1"))),
        )
        ReadCookies.addTo(opts, tiktokLink, 1716355300_000L)
        val headers = opts["headers"] as Map<*, *>
        assertEquals("https://www.tiktok.com/@a/video/1", headers["Referer"])
        val list = headers["Cookies"] as List<*>
        assertEquals("v16-webapp-prime.tiktok.com", (list[0] as Map<*, *>)["host"])
        assertEquals("mine=1", (list.last() as Map<*, *>)["cookie"])
        // A joined pair: the sound's link brings its own.
        val pair = linkedMapOf<String, Any?>("from_read" to true, "parts" to mapOf("audio" to mapOf("url" to tiktokLink)))
        ReadCookies.addTo(pair, "https://elsewhere.test/v.mp4", 1716355300_000L)
        assertEquals(2, ((pair["headers"] as Map<*, *>)["Cookies"] as List<*>).size)
        // A link no read gave, or one noted too long ago, is left alone.
        val plain = linkedMapOf<String, Any?>("from_read" to true)
        ReadCookies.addTo(plain, "https://elsewhere.test/v.mp4", 1716355300_000L)
        assertFalse(plain.containsKey("headers"))
        // The same link pasted or found in the browser (no read mark) never gets the read's cookies.
        val pasted = linkedMapOf<String, Any?>()
        ReadCookies.addTo(pasted, tiktokLink, 1716355300_000L)
        assertFalse(pasted.containsKey("headers"))
        val late = linkedMapOf<String, Any?>("from_read" to true)
        ReadCookies.addTo(late, tiktokLink, 1716355300_000L + 7L * 60 * 60 * 1000)
        assertFalse(late.containsKey("headers"))
        ReadCookies.clear()
    }

    @Test fun aPlaylistResultGivesItsFirstEntry() {
        val raw = JSONObject("""{"_type":"playlist","entries":[{"title":"A","formats":[{"format_id":"x","url":"u"}]}]}""")
        val out = VideoSites.trim(raw)
        assertEquals("A", out.getString("title"))
        assertTrue(out.getJSONArray("formats").length() == 1)
    }

    @Test fun aVkVideoOpenedOverAFeedReadsAsItsOwnPage() {
        assertEquals("https://vk.com/video-22822305_456239018", VideoHosts.vkVideoLink("https://vk.com/feed?z=video-22822305_456239018"))
        assertEquals("https://vk.com/video-1_2", VideoHosts.vkVideoLink("https://m.vk.com/feed?w=x&z=video-1_2%2Fabc"))
        assertEquals("https://vk.com/video-1_2", VideoHosts.vkVideoLink("https://vk.com/feed?z=video-1_2/pl_cat"))
        assertEquals("https://vk.com/clip-1_2", VideoHosts.vkVideoLink("https://vk.com/wall-1_5?z=clip-1_2"))
        assertEquals("https://vk.com/video-1_2", VideoHosts.vkVideoLink("https://vk.com/video-1_2_abc123"))
        assertEquals("https://vk.com/video-1_2", VideoHosts.vkVideoLink("https://vk.com/video-1_2"))
        assertEquals("https://vk.com/feed", VideoHosts.vkVideoLink("https://vk.com/feed"))
        assertEquals("https://vk.com/video_ext.php?oid=-1&id=2", VideoHosts.vkVideoLink("https://vk.com/video_ext.php?oid=-1&id=2"))
        assertEquals("https://example.com/feed?z=video-1_2", VideoHosts.vkVideoLink("https://example.com/feed?z=video-1_2"))
    }

    /** The host list is shared with TypeScript, so every pattern must also be valid Java regex. */
    @Test fun everyHostPatternReadsInJava() {
        val text = java.io.File("../../../constants/videoHosts.json").readText()
        val list = VideoHosts.parse(text)
        assertEquals(JSONObject(text).getJSONArray("hosts").length(), list.size)
        fun page(u: String) = VideoHosts.videoPage(list, u)?.name
        assertEquals("YouTube", page("https://m.youtube.com/watch?v=dQw4w9WgXcQ"))
        assertEquals(null, page("https://www.youtube.com/@channel"))
        assertEquals("Twitch", page("https://clips.twitch.tv/SomeClipSlug"))
        assertEquals(null, page("https://www.twitch.tv/somechannel"))
        assertEquals("Facebook", page("https://www.facebook.com/share/v/1AbCdEf/"))
        assertEquals("VK", page("https://vk.com/feed?z=video-1_2"))
        assertEquals(null, page("https://vk.com/feed"))
        assertEquals(null, page("https://www.linkedin.com/feed/"))
        assertEquals("LinkedIn", page("https://www.linkedin.com/posts/someone_activity-123"))
        assertEquals("dQw4w9WgXcQ", VideoHosts.youTubeId("https://youtu.be/dQw4w9WgXcQ?t=3"))
        assertTrue(VideoHosts.isYouTubePlaylist("https://www.youtube.com/playlist?list=PL123"))
        assertFalse(VideoHosts.isYouTubePlaylist("https://www.youtube.com/playlist?list=RDabc"))
        assertEquals("JioSaavn", page("https://www.jiosaavn.com/song/leja-re/OQsEfQFVUXk"))
        assertEquals("JioSaavn", page("https://www.saavn.com/s/song/hindi/Saathiya/O-Humdum-Suniyo-Re/KAMiazoCblU"))
        assertEquals(null, page("https://www.jiosaavn.com/"))
        assertEquals("Snapchat", page("https://www.snapchat.com/spotlight/W7_EDlXWTBiXAEEniNoMPw"))
        assertEquals("Snapchat", page("https://www.snapchat.com/t/AbCd1234"))
        assertEquals("Snapchat", page("https://story.snapchat.com/p/some-story"))
        assertEquals(null, page("https://www.snapchat.com/"))
    }

    @Test fun jioSaavnAlbumsAndListsArePlaylists() {
        val hosts = VideoHosts.parse(java.io.File("../../../constants/videoHosts.json").readText())
        for (u in listOf(
            "https://www.jiosaavn.com/album/96/buIOjYZDrNA_",
            "https://www.jiosaavn.com/s/playlist/2279fbe391defa793ad7076929a2f5c9/mood-english/LlJ8ZWT1ibN5084vKHRj2Q__",
            "https://www.jiosaavn.com/featured/taaza-tunes/Me5RridRfDk_",
            "https://www.jiosaavn.com/artist/krsna-songs/rYLBEve2z3U_",
        )) {
            assertTrue(u, VideoHosts.isSongList(hosts, u))
            assertTrue(u, VideoHosts.isPlaylist(hosts, u))
        }
        assertFalse(VideoHosts.isPlaylist(hosts, "https://www.jiosaavn.com/song/leja-re/OQsEfQFVUXk"))
        assertFalse(VideoHosts.isPlaylist(hosts, "https://evil.test/album/a/b"))
        assertTrue(VideoHosts.isPlaylist(hosts, "https://www.youtube.com/playlist?list=PL123"))
    }

    /** The same music-link table as scripts/test-video-sites.js: [link, video page, music site, song list, playlist]. */
    @Test fun musicLinksReadAsTheTableSays() {
        val hosts = VideoHosts.parse(java.io.File("../../../constants/videoHosts.json").readText())
        val table = listOf(
            listOf("https://soundcloud.com/ethmusic/lostin-powers-she-so-heavy", true, true, false, false),
            listOf("https://soundcloud.com/ethmusic/sets/summer-mix", true, true, true, true),
            listOf("https://soundcloud.com/ethmusic/sets/summer-mix/s-AbC123", true, true, true, true),
            listOf("https://soundcloud.com/ethmusic/lostin-powers-she-so-heavy/s-AbC123", true, true, false, false),
            listOf("https://on.soundcloud.com/AbCd123", true, true, false, false),
            listOf("https://soundcloud.com/ethmusic/likes", false, true, false, false),
            listOf("https://soundcloud.com/ethmusic/likes/s-AbC123", false, true, false, false),
            listOf("https://soundcloud.com/ethmusic/tracks", false, true, false, false),
            listOf("https://soundcloud.com/ethmusic/info", false, true, false, false),
            listOf("https://soundcloud.com/ethmusic", false, true, false, false),
            listOf("https://music.youtube.com/watch?v=MgNrAu2pzNs&si=x", true, true, false, false),
            listOf("https://music.youtube.com/browse/MPREb_gTAcphH99wE", true, true, true, true),
            listOf("https://music.youtube.com/playlist?list=OLAK5uy_kAbC123", true, true, false, true),
            listOf("https://music.youtube.com/playlist?list=RDCLAK5uy_kAbC123", true, true, false, true),
            listOf("https://music.youtube.com/playlist?list=RDabc123", true, true, false, false),
            listOf("https://artist.bandcamp.com/track/some-song", true, true, false, false),
            listOf("https://artist.bandcamp.com/album/some-album", true, true, true, true),
            listOf("https://artist.bandcamp.com", false, true, false, false),
            listOf("https://artist.bandcamp.com/music", false, true, false, false),
            listOf("https://artist.bandcamp.com/merch", false, true, false, false),
            listOf("https://audiomack.com/song/roosh-williams/extraordinary", true, true, false, false),
            listOf("https://audiomack.com/roosh-williams/song/extraordinary", true, true, false, false),
            listOf("https://audiomack.com/album/flytunezcom/tha-tour-part-2-mixtape", true, true, true, true),
            listOf("https://audiomack.com/flytunezcom/album/tha-tour-part-2-mixtape", true, true, true, true),
            listOf("https://audiomack.com/song/roosh-williams", false, true, false, false),
            listOf("https://audiomack.com/flytunezcom/playlist/summer", false, true, false, false),
            listOf("https://audiomack.com/roosh-williams", false, true, false, false),
        )
        for (row in table) {
            val u = row[0] as String
            assertEquals(u, row[1], VideoHosts.videoPage(hosts, u) != null)
            assertEquals(u, row[2], VideoHosts.isMusic(hosts, u))
            assertEquals(u, row[3], VideoHosts.isSongList(hosts, u))
            assertEquals(u, row[4], VideoHosts.isPlaylist(hosts, u))
        }
        assertTrue(VideoHosts.isYouTubePlaylist("https://www.youtube.com/playlist?list=RDCLAK5uy_kAbC123"))
        assertFalse(VideoHosts.isYouTubePlaylist("https://www.youtube.com/playlist?list=RDabc123"))
    }

    @Test fun aBadListPatternDropsOnlyThatField() {
        val text = """{"hosts":[{"host":"a.test","name":"A","path":"^/v/\\d+","list":"^/(unclosed"},{"host":"b.test","name":"B","path":"^/(bad"}]}"""
        val hosts = VideoHosts.parse(text)
        assertEquals(listOf("a.test"), hosts.map { it.host })
        assertNull(hosts[0].list)
    }

    @Test fun aListEntryLosesYtDlpsOwnFragment() {
        val raw = JSONObject().put("id", "L1").put("entries", org.json.JSONArray(listOf(
            JSONObject().put("id", "OQsEfQFVUXk").put("title", "Leja Re")
                .put("url", "https://www.jiosaavn.com/song/leja-re/OQsEfQFVUXk#__youtubedl_smuggle=%7B%22id%22%3A%22x%22%7D"),
        )))
        val row = VideoSites.trimPlaylist(raw).getJSONArray("entries").getJSONObject(0)
        assertEquals("https://www.jiosaavn.com/song/leja-re/OQsEfQFVUXk", row.getString("url"))
        assertEquals("https://a.test/x#top", VideoSites.plainEntryUrl("https://a.test/x#top"))
    }

    @Test fun snapchatLinksAreSortedBeforeAnyRead() {
        assertEquals("https://www.snapchat.com/spotlight/W7_abc", VideoHosts.snapchatSpotlight("https://www.snapchat.com/spotlight/W7_abc"))
        assertEquals("https://www.snapchat.com/spotlight/W7_abc", VideoHosts.snapchatSpotlight("https://www.snapchat.com/@someone/spotlight/W7_abc?share_id=1"))
        assertTrue(VideoHosts.isSnapchatShort("https://snapchat.com/t/AbCd1234"))
        assertFalse(VideoHosts.isSnapchatStory("https://snapchat.com/t/AbCd1234"))
        assertTrue(VideoHosts.isSnapchatStory("https://story.snapchat.com/p/some-story"))
        assertTrue(VideoHosts.isSnapchatStory("https://www.snapchat.com/add/someone"))
        assertTrue(VideoHosts.isSnapchatStory("https://www.snapchat.com/@someone"))
        assertFalse(VideoHosts.isSnapchatStory("https://www.snapchat.com/spotlight/W7_abc"))
        assertFalse(VideoHosts.isSnapchat("https://notsnapchat.com/spotlight/x"))
    }

    @Test fun aBrokenSnapchatReaderSaysSoPlainly() {
        for (code in listOf(VideoSites.FAILED, VideoSites.NOT_SUPPORTED, VideoSites.NO_VIDEO, VideoSites.OUTDATED)) {
            assertEquals(code, VideoSites.SNAPCHAT_DOWN, VideoSites.snapchatError(VideoSites.VideoSitesException(code, "x")).code)
        }
        for (code in listOf(VideoSites.VIDEO_UNAVAILABLE, VideoSites.CANCELLED, VideoSites.READ_TIMEOUT, VideoSites.SNAPCHAT_STORY)) {
            assertEquals(code, VideoSites.snapchatError(VideoSites.VideoSitesException(code, "x")).code)
        }
    }

    private fun thumbs(vararg w: Int) = org.json.JSONArray(w.map { JSONObject().put("url", "https://scontent.cdninstagram.com/v/p$it.jpg").put("width", it).put("height", it) })

    @Test fun anInstagramCarouselKeepsItsPhotosByPlace() {
        val video = JSONObject().put("id", "v").put("title", "Video by someone")
            .put("formats", org.json.JSONArray(listOf(JSONObject().put("url", "https://scontent.cdninstagram.com/v/a.mp4").put("protocol", "https"))))
        val photo = { JSONObject().put("id", "p").put("title", "Video by someone").put("formats", org.json.JSONArray()).put("thumbnails", thumbs(150, 640, 1080)) }
        val raw = JSONObject().put("_type", "playlist").put("title", "Post by someone").put("extractor_key", "Instagram")
            .put("entries", org.json.JSONArray(listOf(video, photo(), photo())))
        val out = VideoSites.trim(raw)
        val images = out.getJSONArray("images")
        assertEquals(listOf(2, 3), (0 until images.length()).map { images.getJSONObject(it).getInt("position") })
        assertEquals(1, out.getInt("playlist_count"))
        assertEquals(1, out.getJSONArray("formats").length())
        val info = VideoSiteInfo.build(out)
        assertEquals(listOf(2, 3), info.photos.map { it.position })
        assertEquals(1080, info.photos[0].width)
        assertTrue(info.photos[0].url.endsWith("p1080.jpg"))
        assertTrue(info.photos[0].preview.endsWith("p150.jpg"))
        assertEquals("Post by someone 2.jpg", VideoSiteInfo.photoFileName(info.copy(title = "Post by someone"), info.photos[0]))
    }

    @Test fun aCarouselOfPhotosOnlyIsOnePostNotAPlaylist() {
        val photo = { JSONObject().put("title", "Video by someone").put("formats", org.json.JSONArray()).put("thumbnails", thumbs(640, 1080)) }
        val raw = JSONObject().put("_type", "playlist").put("title", "Post by someone").put("extractor_key", "Instagram")
            .put("entries", org.json.JSONArray(listOf(photo(), photo())))
        val out = VideoSites.trim(raw)
        assertFalse(out.optString("_type") == "playlist")
        assertEquals("Post by someone", out.getString("title"))
        assertEquals(0, out.getInt("playlist_count"))
        assertEquals(2, VideoSiteInfo.build(out).photos.size)
    }

    @Test fun onlyInstagramPostsHavePhotos() {
        val raw = JSONObject().put("extractor_key", "Twitter").put("formats", org.json.JSONArray()).put("thumbnails", thumbs(640))
        assertFalse(VideoSites.trim(raw).has("images"))
        val one = JSONObject().put("extractor_key", "Instagram").put("formats", org.json.JSONArray()).put("thumbnails", thumbs(320, 1080))
        assertEquals(1, VideoSites.trim(one).getJSONArray("images").getJSONObject(0).getInt("position"))
    }

    @Test fun aPhotoLinkCarriesItsPlace() {
        val post = "https://www.instagram.com/p/C1abc/"
        assertEquals(3, VideoHosts.photoPosition("$post?img_index=3"))
        assertEquals(null, VideoHosts.photoPosition(post))
        assertEquals(post, VideoHosts.postLink("$post?img_index=3"))
        assertEquals("$post?a=1&b=2", VideoHosts.postLink("$post?a=1&img_index=3&b=2"))
        assertEquals("$post?img_index=5", VideoHosts.photoLink("$post?img_index=2", 5))
        assertEquals(post, com.maglev.engine.share.QuickVideoFlow.photoPage(post, 1, 1))
        assertEquals("$post?img_index=1", com.maglev.engine.share.QuickVideoFlow.photoPage(post, 1, 3))
        assertTrue(VideoHosts.isInstagram("https://www.instagram.com/p/x/"))
        assertFalse(VideoHosts.isInstagram("https://instagram.com.evil.test/p/x/"))
    }

    @Test fun aReelIsNeverAPhotoEvenWithoutItsFormats() {
        // A reel: Video and Audio, and its cover is not a photo.
        val reel = JSONObject().put("extractor_key", "Instagram").put("duration", 12.5)
            .put("formats", org.json.JSONArray(listOf(JSONObject().put("url", "https://scontent.cdninstagram.com/v/a.mp4").put("protocol", "https"))))
            .put("thumbnails", thumbs(640, 1080))
        assertFalse(VideoSites.trim(reel).has("images"))
        // A reel whose formats didn't come still has its length: no photo from its cover, so the read ends on "no video".
        val bare = JSONObject().put("extractor_key", "Instagram").put("duration", 12.5).put("formats", org.json.JSONArray()).put("thumbnails", thumbs(1080))
        assertFalse(VideoSites.trim(bare).has("images"))
    }

    @Test fun aMixedCarouselSaysWhereItsVideosAreAndReadsOneByPlace() {
        fun video(id: String, d: Double) = JSONObject().put("id", id).put("duration", d).put("thumbnail", "https://scontent.cdninstagram.com/v/$id.jpg")
            .put("formats", org.json.JSONArray(listOf(JSONObject().put("url", "https://scontent.cdninstagram.com/v/$id.mp4").put("protocol", "https"))))
        val photo = { JSONObject().put("id", "p").put("formats", org.json.JSONArray()).put("thumbnails", thumbs(640, 1080)) }
        val raw = JSONObject().put("_type", "playlist").put("title", "Post by someone").put("extractor_key", "Instagram")
            .put("entries", org.json.JSONArray(listOf(photo(), video("v2", 8.0), photo(), video("v4", 20.0))))
        val out = VideoSites.trim(raw)
        val items = out.getJSONArray("video_items")
        assertEquals(listOf(2, 4), (0 until items.length()).map { items.getJSONObject(it).getInt("position") })
        assertEquals("v2", out.getString("id"))
        val info = VideoSiteInfo.build(out)
        assertTrue(info.mixed)
        assertEquals(listOf(1, 3), info.photos.map { it.position })
        assertEquals(listOf(2, 4), info.videoItems.map { it.position })
        assertEquals(20.0, info.videoItems[1].durationSec)
        // The video at a place (`img_index`): what a queue entry of All reads.
        assertEquals("v4", VideoSites.trim(raw, 4).getString("id"))
        // A place that holds a photo falls back to the first video.
        assertEquals("v2", VideoSites.trim(raw, 3).getString("id"))
        // A queue entry whose video has no formats on a later read fails instead of saving the first video.
        assertTrue(VideoSites.requestedVideoMissing(raw, 3))
        assertFalse(VideoSites.requestedVideoMissing(raw, 4))
        assertFalse(VideoSites.requestedVideoMissing(raw, null))
        assertFalse(VideoSites.requestedVideoMissing(JSONObject().put("entries", org.json.JSONArray(listOf(photo(), photo()))), 2))
        // A post of photos only, and a video alone, are not mixed.
        val photosOnly = JSONObject().put("_type", "playlist").put("extractor_key", "Instagram").put("entries", org.json.JSONArray(listOf(photo(), photo())))
        assertFalse(VideoSiteInfo.build(VideoSites.trim(photosOnly)).mixed)
        assertFalse(VideoSites.trim(photosOnly).has("video_items"))
        val videosOnly = JSONObject().put("_type", "playlist").put("extractor_key", "Instagram").put("entries", org.json.JSONArray(listOf(video("a", 3.0), video("b", 4.0))))
        assertFalse(VideoSites.trim(videosOnly).has("images"))
        assertFalse(VideoSiteInfo.build(VideoSites.trim(videosOnly)).mixed)
        assertEquals("best", com.maglev.engine.share.QuickVideoFlow.allQuality("2160p"))
        assertEquals("720p", com.maglev.engine.share.QuickVideoFlow.allQuality("720p"))
        assertEquals("best", com.maglev.engine.share.QuickVideoFlow.allQuality("ask"))
    }

    @Test fun photoSitesReadByTheirOwnRules() {
        // X's embed token, as JavaScript works it out: ((id / 1e15) * PI).toString(36) without zeros and dots.
        assertEquals("3uchycv2wqc", PhotoReader.xToken("1585341984679469056"))
        assertEquals("6dq1a2xwd93", PhotoReader.xToken("20"))
        assertEquals("a", PhotoReader.radix36(10.0))
        // A tweet with a photo and a video: the photo by its place, the video's place kept for All.
        val items = listOf(
            PhotoReader.Item(listOf(PhotoReader.Size("https://pbs.twimg.com/media/A?format=png&name=orig", 2000, 1000))),
            PhotoReader.Item(null, "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/b.jpg", 12.0),
        )
        val out = PhotoReader.answer("X", "Post by @a", "https://x.com/a/status/1", items)!!
        val info = VideoSiteInfo.build(out)
        assertEquals(listOf(1), info.photos.map { it.position })
        assertEquals("png", info.photos[0].ext)
        assertEquals(listOf(2), info.videoItems.map { it.position })
        assertTrue(info.options.isEmpty())
        // Only videos: no photo answer at all (a video's picture is not a photo).
        assertEquals(null, PhotoReader.answer("X", "t", "https://x.com/a/status/1", listOf(PhotoReader.Item(null, "https://p/b.jpg", 3.0))))
        // A video read gets the tweet's photos only when there are photos and videos together.
        val video = JSONObject().put("formats", org.json.JSONArray(listOf(JSONObject().put("url", "https://v/a.mp4"))))
        assertTrue(PhotoReader.mixInto(JSONObject(video.toString()), out).has("images"))
        val photosOnly = PhotoReader.answer("X", "t", "u", items.take(1))
        assertFalse(PhotoReader.mixInto(JSONObject(video.toString()), photosOnly).has("images"))
        assertEquals("X", PhotoReader.siteOf("https://twitter.com/a/status/1"))
        // A Bluesky original names its file type in the fragment; a Tumblr video page is not a photo post; pin.it is Pinterest.
        assertEquals("png", VideoSiteInfo.photoExtOf("https://pds.example/xrpc/com.atproto.sync.getBlob?did=d&cid=c#format=png"))
        assertTrue(PhotoReader.isVideoPage("<meta property=\"og:type\" content=\"video.other\"><meta property=\"og:image\" content=\"https://a/b.jpg\">"))
        assertFalse(PhotoReader.isVideoPage("<meta property=\"og:type\" content=\"article\"><meta property=\"og:image\" content=\"https://a/b.jpg\">"))
        assertTrue(VideoHosts.isPinterest("https://pin.it/abc"))
        assertEquals(null, PhotoReader.siteOf("https://www.youtube.com/watch?v=x"))
        // The page's pictures: every og:image in order, unescaped, https only; Tumblr asked at its largest size.
        val html = """<meta property="og:image" content="https://64.media.tumblr.com/a/s640x960/b.jpg"><meta name="og:image" content='https://x.test/c.jpg?a=1&amp;b=2'><meta property="og:image" content="http://x.test/d.jpg">"""
        assertEquals(listOf("https://64.media.tumblr.com/a/s640x960/b.jpg", "https://x.test/c.jpg?a=1&b=2"), PhotoReader.ogImages(html))
        assertEquals("https://64.media.tumblr.com/a/s2048x3072/b.jpg", PhotoReader.biggestTumblr("https://64.media.tumblr.com/a/s640x960/b.jpg"))
        assertEquals("first line", PhotoReader.titleOf("first line https://t.co/x\nsecond", "f"))
    }

    @Test fun anXItemIsPlacedInItsPath() {
        val post = "https://x.com/a/status/123"
        assertEquals(3, VideoHosts.photoPosition("$post/photo/3"))
        assertEquals(2, VideoHosts.photoPosition("$post/video/2?s=20"))
        assertEquals("$post?s=20", VideoHosts.postLink("$post/video/2?s=20"))
        assertEquals("$post/photo/4?s=20", VideoHosts.photoLink("$post/photo/1?s=20", 4))
        assertEquals("$post/photo/1", com.maglev.engine.share.QuickVideoFlow.photoPage(post, 1, 2))
        assertEquals("png", VideoSiteInfo.photoExtOf("https://pbs.twimg.com/media/A?format=png&name=orig"))
    }

    @Test fun aPinterestPhotoPinKeepsItsSizes() {
        val pin = JSONObject().put("extractor_key", "Pinterest").put("formats", org.json.JSONArray()).put("thumbnails", thumbs(236, 736, 1200))
        assertEquals(1, VideoSites.trim(pin).getJSONArray("images").length())
        val videoPin = JSONObject(pin.toString()).put("duration", 9.0)
        assertFalse(VideoSites.trim(videoPin).has("images"))
        assertTrue(VideoHosts.isPinterest("https://in.pinterest.com/pin/1/"))
    }

    @Test fun streamOnlyLockedLiveAndUpcomingAreTheirOwnErrors() {
        fun fmts(vararg p: Pair<String, Boolean>) = JSONObject().put(
            "formats", org.json.JSONArray(p.map { JSONObject().put("protocol", it.first).put("has_drm", it.second) }),
        )
        assertEquals(VideoSites.STREAM_ONLY, VideoSites.checkReadable(fmts("m3u8_native" to false, "http_dash_segments" to false))?.code)
        // Playlists the stream path can save (SoundCloud's AAC) make a readable page; picture-only, Opus and locked ones don't.
        fun stream(vcodec: String, acodec: String, drm: Boolean = false) = JSONObject()
            .put("protocol", "m3u8_native").put("url", "https://s.test/a.m3u8").put("vcodec", vcodec).put("acodec", acodec).put("has_drm", drm)
        fun read(vararg f: JSONObject) = JSONObject().put("formats", org.json.JSONArray(f.toList()))
        assertEquals(null, VideoSites.checkReadable(read(stream("none", "mp4a.40.2"))))
        assertEquals(VideoSites.STREAM_ONLY, VideoSites.checkReadable(read(stream("avc1.4D401F", "none")))?.code)
        assertEquals(VideoSites.STREAM_ONLY, VideoSites.checkReadable(read(stream("none", "opus")))?.code)
        assertEquals(VideoSites.PROTECTED, VideoSites.checkReadable(read(stream("none", "mp4a.40.2", drm = true)))?.code)
        assertEquals(VideoSites.PROTECTED, VideoSites.checkReadable(fmts("https" to true, "m3u8_native" to true))?.code)
        assertEquals(null, VideoSites.checkReadable(fmts("https" to false, "m3u8_native" to false)))
        assertEquals(VideoSites.LIVE, VideoSites.checkReadable(JSONObject().put("is_live", true))?.code)
        assertEquals(VideoSites.UPCOMING, VideoSites.checkReadable(JSONObject().put("live_status", "is_upcoming"))?.code)
        // A private video is unavailable, not a sign-in.
        assertEquals(VideoSites.VIDEO_UNAVAILABLE, VideoSites.classify("ERROR: Private video. Sign in if you've been granted access").code)
    }

    // The classify table of specs/video-sites-cookies: what a read with or without your account says on stderr.

    private val ytAuth = listOf(
        Cookie(".youtube.com", "/", "LOGIN_INFO", "login-info-value", 0L, true, true),
        Cookie(".youtube.com", "/", "SAPISID", "sapisid-value-1234", 0L, true, false),
    )
    private val withYoutube = VideoSites.AccountUse("youtube.com", SignInSource.BROWSER, ytAuth)
    private val ageGate = "ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate for some users. " +
        "Use --cookies-from-browser or --cookies for the authentication."
    private val rotatedWarning = "WARNING: [youtube] The provided YouTube account cookies are no longer valid. " +
        "They have likely been rotated in the browser as a security measure."

    @Test fun ageGateWithoutAccountNeedsLogin() {
        val e = VideoSites.classify(ageGate, null, "youtube.com")
        assertEquals(VideoSites.NEEDS_LOGIN, e.code)
        assertEquals("youtube.com", e.site)
    }

    @Test fun ageGateWithGoodAccountIsBlocked() {
        val e = VideoSites.classify(ageGate, withYoutube, "youtube.com")
        assertEquals(VideoSites.BLOCKED_WITH_SIGN_IN, e.code)
        assertFalse(e.stale)
    }

    @Test fun rotatedCookiesAreRefusedAndStale() {
        val e = VideoSites.classify("$rotatedWarning\n$ageGate", withYoutube, "youtube.com")
        assertEquals(VideoSites.SIGN_IN_REFUSED, e.code)
        assertTrue(e.stale)
    }

    @Test fun rotatedWarningWithUnrelatedErrorIsNotASignIn() {
        val e = VideoSites.classify("$rotatedWarning\nERROR: [youtube] x: Requested format is not available", withYoutube, "youtube.com")
        assertEquals(VideoSites.FAILED, e.code)
        assertTrue(e.stale)
    }

    @Test fun warningsNeverMakeASignIn() {
        val a = VideoSites.classify(
            "WARNING: [youtube] x: sign in may help\nERROR: unable to download video data: HTTP Error 403: Forbidden", withYoutube, "youtube.com",
        )
        assertEquals(VideoSites.FAILED, a.code)
        val b = VideoSites.classify("WARNING: some cookies were dropped\nERROR: Unable to connect to host", null, "example.com")
        assertEquals(VideoSites.FAILED, b.code)
    }

    @Test fun privateVideoWithCookiesHintOffersSignIn() {
        val e = VideoSites.classify(
            "ERROR: [youtube] x: Private video. Sign in if you've been granted access to this video. Use --cookies for the authentication.",
            null, "youtube.com",
        )
        assertEquals(VideoSites.NEEDS_LOGIN, e.code)
    }

    @Test fun removedVideoStaysUnavailable() {
        val e = VideoSites.classify("ERROR: [youtube] x: Video unavailable. This video has been removed by the uploader", null, "youtube.com")
        assertEquals(VideoSites.VIDEO_UNAVAILABLE, e.code)
    }

    @Test fun embeddedVideoAsksForTheEmbeddedSite() {
        val e = VideoSites.classify("ERROR: [generic] Unable to download webpage\n$ageGate", null, "blog.example")
        assertEquals(VideoSites.NEEDS_LOGIN, e.code)
        assertEquals("youtube.com", e.site)
    }

    @Test fun otherSiteNamesItsOwnSite() {
        val e = VideoSites.classify("ERROR: [instagram] x: This content requires login. Use --cookies for the authentication.", null, "instagram.com")
        assertEquals(VideoSites.NEEDS_LOGIN, e.code)
        assertEquals("instagram.com", e.site)
    }

    @Test fun membersOnlyWithAccountIsRefused() {
        val e = VideoSites.classify(
            "ERROR: [youtube] x: This video is only available to members. Join this channel to get access.", withYoutube, "youtube.com",
        )
        assertEquals(VideoSites.SIGN_IN_REFUSED, e.code)
    }

    private val igAuth = listOf(
        Cookie(".instagram.com", "/", "sessionid", "ig-session-value-1234", 0L, true, true),
        Cookie(".instagram.com", "/", "ds_user_id", "123456789", 0L, true, false),
    )
    private val withInstagram = VideoSites.AccountUse("instagram.com", SignInSource.BROWSER, igAuth)

    @Test fun rateLimitIsItsOwnCode() {
        val msg = "ERROR: [youtube] x: This content isn't available, try again later. The current session has been rate-limited by YouTube for up to an hour."
        assertEquals(VideoSites.RATE_LIMITED, VideoSites.classify(msg, null, "youtube.com").code)
        assertEquals(VideoSites.RATE_LIMITED, VideoSites.classify(msg, withYoutube, "youtube.com").code)
    }

    @Test fun cookieValuesNeverSurviveTheScrub() {
        val e = VideoSites.classify("ERROR: Unable to connect: sapisid-value-1234", withYoutube, "youtube.com")
        assertFalse((e.message ?: "").contains("sapisid-value-1234"))
    }

    @Test fun aBatchTakesQuickLinksBeforeVideoPages() {
        val kinds = listOf("video", "torrent", "video", "file")
        assertEquals(1, BatchRules.nextIndex(List(4) { "waiting" }, kinds))
        assertEquals(3, BatchRules.nextIndex(listOf("waiting", "added", "waiting", "waiting"), kinds))
        assertEquals(0, BatchRules.nextIndex(listOf("waiting", "added", "waiting", "added"), kinds))
        assertEquals(2, BatchRules.nextIndex(listOf("added", "added", "adding", "waiting"), kinds))
        assertEquals(-1, BatchRules.nextIndex(listOf("added", "failed", "stopped", "removed"), kinds))
    }

    @Test fun aSiteStopOnlyStopsVideoPagesOnThatSite() {
        assertEquals("youtube.com", BatchRules.siteOf("https://youtu.be/abc"))
        assertEquals("example.org", BatchRules.siteOf("https://www.example.org/a"))
        assertTrue(BatchRules.stoppedBy("video", "youtube.com", "youtube.com"))
        assertFalse(BatchRules.stoppedBy("video", "vimeo.com", "youtube.com"))
        assertFalse(BatchRules.stoppedBy("torrent", "youtube.com", "youtube.com"))
        // A link that isn't a file on a stopped site (an embed page) fails with the stop's code instead of reading it.
        assertEquals("youtube.com", BatchRules.siteOf("https://www.youtube.com/embed/abc"))
        assertEquals(VideoSites.RATE_LIMITED, BatchRules.guessStoppedBy("youtube.com", VideoSites.RATE_LIMITED))
        assertNull(BatchRules.guessStoppedBy("youtube.com", ""))
        assertNull(BatchRules.guessStoppedBy("", VideoSites.RATE_LIMITED))
    }

    @Test fun batchCountsAndUndoTargets() {
        val c = BatchRules.counts(listOf("added", "added", "duplicate", "removed", "waiting", "adding", "no_space"))
        assertEquals(2, c["added"]); assertEquals(1, c["duplicate"]); assertEquals(2, c["waiting"]); assertEquals(1, c["noSpace"])
        assertTrue(BatchRules.undoRemoves("added", false))
        assertFalse(BatchRules.undoRemoves("added", true))
        assertFalse(BatchRules.undoRemoves("duplicate", false))
    }

    @Test fun batchLinkRules() {
        assertTrue(BatchRules.fitsKind("torrent", "magnet:?xt=urn:btih:abc"))
        assertFalse(BatchRules.fitsKind("file", "magnet:?xt=urn:btih:abc"))
        assertFalse(BatchRules.needsNetwork("torrent", "magnet:?xt=urn:btih:abc"))
        assertTrue(BatchRules.needsNetwork("torrent", "https://a.test/x.torrent"))
        assertEquals("q1:e3", BatchRules.mark("q1", "e3"))
        // Undo deletes a torrent's files only when the engine found none of them on disk at the add.
        assertTrue(BatchRules.torrentFilesOurs(mapOf("files_were_there" to false)))
        assertFalse(BatchRules.torrentFilesOurs(mapOf("files_were_there" to true)))
        assertFalse(BatchRules.torrentFilesOurs(mapOf("id" to "abc")))
        assertFalse(BatchRules.torrentFilesOurs(null))
        assertEquals(1080, BatchRules.heightOf("1080p"))
        assertEquals(null, BatchRules.heightOf("audio"))
        assertEquals("timeout", BatchRules.resultFor("METADATA_TIMEOUT"))
    }

    @get:Rule val workTmp = TemporaryFolder()

    private fun workDir(): File = File(workTmp.root, "video-work")

    private fun makeQueue(
        id: String = "queue-1",
        batch: Boolean = true,
        entryCount: Int = 3,
        kind: String = "file",
        state: String = "running",
    ): JSONObject {
        val entries = JSONArray()
        for (i in 0 until entryCount) {
            val url = when (kind) {
                "torrent" -> "magnet:?xt=urn:btih:${"%040x".format(i + 1)}"
                "video" -> "https://example.com/watch?v=vid$i"
                else -> "https://example.com/files/item-$i.zip"
            }
            val e = JSONObject()
                .put("id", "e$i")
                .put("title", if (kind == "video") "" else "Item $i")
                .put("url", url)
                .put("result", "waiting")
            if (batch) e.put("kind", kind)
            entries.put(e)
        }
        return JSONObject()
            .put("id", id)
            .put("kind", "queue")
            .put("batch", batch)
            .put("title", "Test queue")
            .put("pageUrl", "")
            .put("quality", "720p")
            .put("signIn", VideoSites.SIGN_IN_AUTO)
            .put("state", state)
            .put("createdAt", 1_000L)
            .put("entries", entries)
    }

    private fun existingTransfers(count: Int = 200): Map<String, Any?> {
        val downloads = (0 until count).map { i ->
            mapOf<String, Any?>(
                "id" to "existing-$i",
                "page_url" to "https://other.example/watch?v=old$i",
                "origin" to "other-queue:e$i",
            )
        }
        val torrents = (0 until count / 2).map { i ->
            mapOf<String, Any?>(
                "id" to "%040x".format(10_000 + i),
            )
        }
        return mapOf("ok" to true, "downloads" to downloads, "torrents" to torrents)
    }

    @Test fun lazyLoadPopulatesCacheOnceAndReturnsIndependentCopies() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val diskReads = AtomicInteger(0)
        val writer = WorkStore(syncFd = { syncs.incrementAndGet() })
        writer.save(dir, makeQueue("queue-a", entryCount = 2), sync = true)
        writer.save(
            dir,
            JSONObject()
                .put("id", "job-1")
                .put("kind", "job")
                .put("url", "https://www.youtube.com/watch?v=abc")
                .put("state", "reading")
                .put("createdAt", 2_000L),
            sync = true,
        )
        assertEquals(2, syncs.get())

        val reader = WorkStore(syncFd = { syncs.incrementAndGet() })
        reader.onDiskRead = { _, _ -> diskReads.incrementAndGet() }

        val first = reader.load(dir, "queue-a")!!
        assertEquals(1, diskReads.get())
        // Mutating the returned copy must not affect the cached object.
        first.put("state", "stopped")
        first.getJSONArray("entries").getJSONObject(0).put("result", "failed")

        assertEquals("running", reader.load(dir, "queue-a")!!.getString("state"))
        assertEquals("waiting", reader.load(dir, "queue-a")!!.getJSONArray("entries").getJSONObject(0).getString("result"))
        assertEquals(2, reader.all(dir).size)
        assertTrue(reader.exists(dir, "queue-a"))
        assertTrue(reader.busy(dir))
        assertEquals(setOf("queue-a", "job-1"), reader.liveIds(dir))
        assertEquals(1, reader.readingJobs(dir).size)
        assertEquals("youtube.com", reader.readingJobs(dir)[0].host)
        assertEquals(1, diskReads.get())
    }

    @Test fun unsyncedSaveRenamesAtomicallyAndSyncedSaveCallsSync() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })

        val q = makeQueue("queue-sync", entryCount = 2)
        store.save(dir, q, sync = true)
        assertEquals(1, syncs.get())

        q.getJSONArray("entries").getJSONObject(0).put("result", "adding")
        store.save(dir, q, sync = false)
        assertEquals(1, syncs.get())
        assertTrue(File(dir, "queue-sync.json").isFile)
        assertFalse(File(dir, "queue-sync.json.tmp").exists())

        // Reloading from disk after simulated restart sees the unsynced atomic rename.
        store.reset()
        val reloaded = store.load(dir, "queue-sync")!!
        assertEquals("adding", reloaded.getJSONArray("entries").getJSONObject(0).getString("result"))

        // Lifecycle checkpoint syncs explicitly.
        reloaded.put("state", "done")
        store.save(dir, reloaded, sync = true)
        assertEquals(2, syncs.get())
    }

    @Test fun putMemoryDoesNotWriteToDiskAndRevertsOnRestart() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val writes = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })
        store.onWrite = { _, _, _ -> writes.incrementAndGet() }

        val q = makeQueue("queue-mem", batch = false, entryCount = 2, kind = "video")
        store.save(dir, q, sync = true)
        assertEquals(1, syncs.get())
        assertEquals(1, writes.get())

        val transient = store.load(dir, "queue-mem")!!
        transient.getJSONArray("entries").getJSONObject(0).put("result", "reading").put("title", "Temp title")
        store.putMemory(dir, transient)

        assertEquals(1, syncs.get())
        assertEquals(1, writes.get())
        assertEquals("reading", store.load(dir, "queue-mem")!!.getJSONArray("entries").getJSONObject(0).getString("result"))
        assertEquals("Temp title", store.load(dir, "queue-mem")!!.getJSONArray("entries").getJSONObject(0).getString("title"))

        // Process death clears memory: reading/intermediate title reset to waiting.
        store.reset()
        val afterRestart = store.load(dir, "queue-mem")!!.getJSONArray("entries").getJSONObject(0)
        assertEquals("waiting", afterRestart.getString("result"))
        assertEquals("", afterRestart.getString("title"))
    }

    @Test fun syncCheckpointFiresByEntryCountAndElapsedTime() {
        val now = AtomicLong(0L)
        val cp = SyncCheckpoint(everyEntries = 25, everyMs = 5_000L, clockMs = { now.get() })
        assertFalse(cp.shouldSync())
        repeat(24) { cp.noteEntrySettled() }
        assertFalse(cp.shouldSync())
        cp.noteEntrySettled()
        assertTrue(cp.shouldSync())
        cp.markSynced()
        assertFalse(cp.shouldSync())

        now.set(4_999L)
        assertFalse(cp.shouldSync())
        now.set(5_000L)
        assertTrue(cp.shouldSync())
        cp.markSynced()
        assertFalse(cp.shouldSync())
    }

    @Test fun claimLinkPerformsZeroSnapshotsAndTorrentSkipsRefreshedOther() {
        val dir = workDir()
        val store = WorkStore(syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint()
        val snapshots = AtomicInteger(0)
        val q = makeQueue("queue-poll", batch = true, entryCount = 2, kind = "file")
        store.save(dir, q, sync = true)

        val claimed = PlaylistQueue.claimWithStore(
            store = store,
            dir = dir,
            lock = addLock,
            cp = cp,
            qid = "queue-poll",
            eid = "e0",
            there = null, // claimLink() passes null
            snapProvider = { snapshots.incrementAndGet(); emptyMap() },
        )
        assertTrue(claimed)
        assertEquals(0, snapshots.get())

        // Torrent entries skip refreshedOther() even when the same id appears in downloads().
        val torrentEntry = JSONObject().put("id", "t0").put("kind", "torrent").put("result", "adding")
        val snapWithMatchingDownload = mapOf(
            "ok" to true,
            "downloads" to listOf(mapOf<String, Any?>("id" to "abc", "origin" to "other")),
        )
        assertFalse(
            PlaylistQueue.settle(
                torrentEntry,
                mapOf("ok" to true, "id" to "abc"),
                batch = true,
                mark = "queue-poll:t0",
                recovering = false,
                knownId = "abc",
                isTorrent = true,
                snap = snapWithMatchingDownload,
            ),
        )
        assertEquals("added", torrentEntry.getString("result"))
        assertFalse(torrentEntry.optBoolean("preexisting"))

        // File entries still catch preexisting downloads via refreshedOther() using the passed snapshot.
        val fileEntry = JSONObject().put("id", "f0").put("kind", "file").put("result", "adding")
        assertFalse(
            PlaylistQueue.settle(
                fileEntry,
                mapOf("ok" to true, "id" to "abc"),
                batch = true,
                mark = "queue-poll:f0",
                recovering = false,
                isTorrent = false,
                snap = snapWithMatchingDownload,
            ),
        )
        assertEquals("duplicate", fileEntry.getString("result"))
        assertTrue(fileEntry.getBoolean("preexisting"))
    }

    @Test fun claimAndCommitDoNotHoldStateLockDuringSnapshotOrAdd() {
        val dir = workDir()
        val stateLock = Any()
        val store = WorkStore(stateLock = stateLock, syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint()
        store.save(dir, makeQueue("queue-locks", batch = true, entryCount = 1, kind = "file"), sync = true)

        var stateLockHeldInSnap = true
        var stateLockHeldInAdd = true
        assertTrue(
            PlaylistQueue.claimWithStore(
                store = store,
                dir = dir,
                lock = addLock,
                cp = cp,
                qid = "queue-locks",
                eid = "e0",
                there = { false },
                snapProvider = {
                    stateLockHeldInSnap = Thread.holdsLock(stateLock)
                    emptyMap()
                },
            ),
        )
        assertFalse(stateLockHeldInSnap)

        val full = PlaylistQueue.commitWithStore(
            store = store,
            dir = dir,
            lock = addLock,
            cp = cp,
            qid = "queue-locks",
            eid = "e0",
            isHeld = { false },
            add = {
                stateLockHeldInAdd = Thread.holdsLock(stateLock)
                mapOf("ok" to true, "id" to "dl-0")
            },
        )
        assertEquals(false, full)
        assertFalse(stateLockHeldInAdd)
    }

    @Test fun restartAfterUnsyncedAddingAdoptsDownloadWithoutDuplicating() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })
        val addLock = Any()
        val cp = SyncCheckpoint()
        val q = makeQueue("queue-crash", batch = true, entryCount = 2, kind = "file")
        store.save(dir, q, sync = true)
        assertEquals(1, syncs.get())

        // Unsynced `adding` write before addDownload.
        assertTrue(PlaylistQueue.claimWithStore(store, dir, addLock, cp, "queue-crash", "e0", there = null))
        assertEquals(1, syncs.get())

        // Engine received the download, then process died before commit wrote `added`.
        val snapAfterRestart = mapOf(
            "ok" to true,
            "downloads" to listOf(
                mapOf<String, Any?>("id" to "dl-created", "origin" to BatchRules.mark("queue-crash", "e0")),
            ),
            "torrents" to emptyList<Map<String, Any?>>(),
        )
        store.reset()

        val reloaded = store.load(dir, "queue-crash")!!
        val e0 = reloaded.getJSONArray("entries").getJSONObject(0)
        assertEquals("adding", e0.getString("result"))
        assertEquals("dl-created", PlaylistQueue.findAdd(reloaded, e0, snapAfterRestart))

        // Verify playlist video recovery by pageLinkMatches too.
        val pq = makeQueue("queue-pl", batch = false, entryCount = 1, kind = "video")
        val pe = pq.getJSONArray("entries").getJSONObject(0)
        val plSnap = mapOf(
            "ok" to true,
            "downloads" to listOf(
                mapOf<String, Any?>("id" to "vid-created", "page_url" to pe.getString("url")),
            ),
        )
        assertEquals("vid-created", PlaylistQueue.findAdd(pq, pe, plSnap))
        assertNull(PlaylistQueue.findAdd(pq, pe, mapOf("ok" to true, "downloads" to emptyList<Map<String, Any?>>())))
    }

    @Test fun aFullQueueWritesItsEntriesWithFewSyncsAndOnePollEach() {
        runFullQueue(batch = true, kind = "file")
        runFullQueue(batch = false, kind = "video")
    }

    /** Runs a 500-entry queue through claim and commit: every entry is on disk at the end, with at most 22 fsyncs. */
    private fun runFullQueue(batch: Boolean, kind: String) {
        val dir = File(workTmp.root, "full-${if (batch) "batch" else "playlist"}-$kind")
        val syncs = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })
        val addLock = Any()
        val cp = SyncCheckpoint(clockMs = { 0L })
        val qid = if (batch) "queue-full-batch" else "queue-full-playlist"
        store.save(dir, makeQueue(qid, batch = batch, entryCount = PlaylistQueue.MAX_ENTRIES, kind = kind), sync = true)
        cp.markSynced()
        val snap = existingTransfers(200)
        val snapshots = AtomicInteger(0)
        for (i in 0 until PlaylistQueue.MAX_ENTRIES) {
            val eid = "e$i"
            val iterSnap = run { snapshots.incrementAndGet(); snap }
            assertFalse(PlaylistQueue.diskFull(iterSnap))
            if (!batch) {
                val reading = store.load(dir, qid)!!
                reading.getJSONArray("entries").getJSONObject(i).put("result", "reading").put("title", "Video $i")
                store.putMemory(dir, reading)
            }
            assertTrue(PlaylistQueue.claimWithStore(store = store, dir = dir, lock = addLock, cp = cp, qid = qid, eid = eid, there = null, snap = iterSnap))
            PlaylistQueue.commitWithStore(
                store = store, dir = dir, lock = addLock, cp = cp, qid = qid, eid = eid,
                snap = iterSnap, isHeld = { false }, add = { mapOf("ok" to true, "id" to "new-$i") },
            )
        }
        synchronized(addLock) {
            val done = store.load(dir, qid)!!
            done.put("state", "done")
            store.save(dir, done, sync = true)
        }
        store.reset()
        val finalQ = store.load(dir, qid)!!
        assertEquals("done", finalQ.getString("state"))
        val arr = finalQ.getJSONArray("entries")
        assertEquals(PlaylistQueue.MAX_ENTRIES, arr.length())
        for (i in 0 until arr.length()) assertEquals("added", arr.getJSONObject(i).getString("result"))
        assertTrue("Expected <= 22 syncs, got ${syncs.get()}", syncs.get() <= 22)
        assertEquals(PlaylistQueue.MAX_ENTRIES, snapshots.get())
    }

    @Test fun finishUndoReturnsFalseOnFailedSnapshotWithoutRemoving() {
        val q = makeQueue("queue-undo-err", batch = true, entryCount = 1, kind = "file", state = "undoing")
        q.getJSONArray("entries").getJSONObject(0)
            .put("result", "added")
            .put("downloadId", "dl-1")
        var removeCalled = false
        var commitCalled = false
        val done = PlaylistQueue.finishUndoWith(
            q = q,
            snap = emptyMap(),
            remove = { _, _, _ -> removeCalled = true; mapOf("ok" to true) },
            retryDelay = {},
            commit = { _, _ -> commitCalled = true },
        )
        assertFalse(done)
        assertFalse(removeCalled)
        assertFalse(commitCalled)
    }

    @Test fun settleTreatsRefreshedFlagAsDuplicateEvenWithEmptySnap() {
        val fileEntry = JSONObject().put("id", "f0").put("kind", "file").put("result", "adding")
        assertFalse(
            PlaylistQueue.settle(
                fileEntry,
                mapOf("ok" to true, "id" to "existing-dl", "refreshed" to true),
                batch = true,
                mark = "queue-1:f0",
                recovering = false,
                isTorrent = false,
                snap = emptyMap(),
            ),
        )
        assertEquals("duplicate", fileEntry.getString("result"))
        assertTrue(fileEntry.getBoolean("preexisting"))
    }

    @Test fun ensureLoadedReportsUnreadableEmptyAndMismatchedFiles() {
        val dir = workDir()
        dir.mkdirs()
        File(dir, "corrupt.json").writeText("{not valid json")
        File(dir, "empty.json").writeBytes(ByteArray(0))
        File(dir, "wrong-stem.json").writeText(
            JSONObject()
                .put("id", "other-id")
                .put("kind", "job")
                .put("url", "https://example.com/v")
                .put("state", "reading")
                .toString(),
        )
        File(dir, "good-job.json").writeText(
            JSONObject()
                .put("id", "good-job")
                .put("kind", "job")
                .put("url", "https://example.com/v")
                .put("state", "reading")
                .put("createdAt", 1L)
                .toString(),
        )

        val reported = mutableListOf<String>()
        val store = WorkStore(
            syncFd = {},
            onUnreadable = { name, _ -> synchronized(reported) { reported.add(name) } },
        )
        val loaded = store.all(dir)
        assertEquals(listOf("good-job"), loaded.map { it.getString("id") })
        assertEquals(setOf("corrupt.json", "empty.json", "wrong-stem.json"), reported.toSet())
    }

    @Test fun aFailedAddIsOnDiskBeforeTheNextWrite() {
        val dir = workDir()
        val store = WorkStore(syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint(clockMs = { 0L })
        store.save(dir, makeQueue("queue-fail", batch = true, entryCount = 2, kind = "file"), sync = true)
        assertTrue(PlaylistQueue.claimWithStore(store, dir, addLock, cp, "queue-fail", "e0", there = null))
        PlaylistQueue.commitWithStore(
            store = store, dir = dir, lock = addLock, cp = cp, qid = "queue-fail", eid = "e0",
            isHeld = { false }, add = { mapOf("ok" to false, "code" to "HTTP_ERROR") },
        )
        // Killed right after: the entry must not come back at `adding` and run again.
        store.reset()
        val e0 = store.load(dir, "queue-fail")!!.getJSONArray("entries").getJSONObject(0)
        assertEquals("failed", e0.getString("result"))
        assertEquals("HTTP_ERROR", e0.getString("code"))
    }

    @Test fun aPlaylistDuplicateIsOnDiskSoARestartNeverTakesItAsOurs() {
        val dir = workDir()
        val store = WorkStore(syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint(clockMs = { 0L })
        store.save(dir, makeQueue("queue-dup", batch = false, entryCount = 2, kind = "video"), sync = true)
        assertTrue(PlaylistQueue.claimWithStore(store, dir, addLock, cp, "queue-dup", "e0", there = null))
        PlaylistQueue.commitWithStore(
            store = store, dir = dir, lock = addLock, cp = cp, qid = "queue-dup", eid = "e0",
            isHeld = { false }, add = { mapOf("ok" to false, "code" to "DUPLICATE") },
        )
        store.reset()
        val e0 = store.load(dir, "queue-dup")!!.getJSONArray("entries").getJSONObject(0)
        assertEquals("duplicate", e0.getString("result"))
    }

    @Test fun anEmptyQueueFileAfterAPowerCutLoadsTheLastSyncedCopy() {
        val dir = workDir()
        val store = WorkStore(syncFd = { })
        val q = makeQueue("queue-bak", batch = true, entryCount = 2, kind = "file")
        store.save(dir, q, sync = true)
        q.getJSONArray("entries").getJSONObject(0).put("result", "adding")
        store.save(dir, q, sync = false)
        // A power cut after the unsynced rename can leave the file empty.
        File(dir, "queue-bak.json").writeBytes(ByteArray(0))
        store.reset()
        val loaded = store.load(dir, "queue-bak")!!
        assertEquals("waiting", loaded.getJSONArray("entries").getJSONObject(0).getString("result"))
        // A forgotten item takes its copy with it, so it never comes back.
        store.delete(dir, "queue-bak")
        assertFalse(File(dir, "queue-bak.json.bak").exists())
        store.reset()
        assertNull(store.load(dir, "queue-bak"))
    }
}
