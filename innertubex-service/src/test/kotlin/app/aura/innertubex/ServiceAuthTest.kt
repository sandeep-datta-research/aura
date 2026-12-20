package app.aura.innertubex

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ServiceAuthTest {
    private val token = "a".repeat(64)

    @Test
    fun `accepts the configured service token`() {
        assertTrue(ServiceAuth.isAuthorized(token, token))
    }

    @Test
    fun `rejects missing malformed and incorrect authorization`() {
        assertFalse(ServiceAuth.isAuthorized(token, null))
        assertFalse(ServiceAuth.isAuthorized(token, " "))
        assertFalse(ServiceAuth.isAuthorized(token, "Bearer ${"b".repeat(64)}"))
        assertFalse(ServiceAuth.isAuthorized(token, "Bearer $token"))
    }
}
