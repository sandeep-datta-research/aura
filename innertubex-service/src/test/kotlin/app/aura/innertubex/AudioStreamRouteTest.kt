package app.aura.innertubex

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AudioStreamRouteTest {
    @Test
    fun `only HTTPS googlevideo subdomains are accepted`() {
        assertTrue(approvedMediaUrl("https://r1.googlevideo.com/videoplayback?x=1"))
        for (url in listOf("http://r1.googlevideo.com/x", "https://googlevideo.com.evil.test/x",
            "https://user@r1.googlevideo.com/x", "https://r1.googlevideo.com:8443/x", "file:///tmp/x")) {
            assertFalse(approvedMediaUrl(url))
        }
    }

    @Test
    fun `only single byte ranges are accepted`() {
        assertTrue(validByteRange("bytes=0-1023"))
        assertTrue(validByteRange("bytes=1024-"))
        assertTrue(validByteRange("bytes=-512"))
        assertFalse(validByteRange("bytes=0-1,5-6"))
        assertFalse(validByteRange("bytes=\r\nX-Test: 1"))
    }
}
