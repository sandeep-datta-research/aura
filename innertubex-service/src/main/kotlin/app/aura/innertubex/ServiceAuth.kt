package app.aura.innertubex

import java.security.MessageDigest

internal object ServiceAuth {
    fun isAuthorized(expectedToken: String, suppliedHeader: String?): Boolean {
        val supplied = suppliedHeader?.trim().orEmpty()
        if (supplied.isEmpty()) return false
        return MessageDigest.isEqual(
            supplied.toByteArray(Charsets.UTF_8),
            expectedToken.toByteArray(Charsets.UTF_8),
        )
    }
}
