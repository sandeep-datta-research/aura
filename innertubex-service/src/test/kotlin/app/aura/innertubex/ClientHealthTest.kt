package app.aura.innertubex

import kotlin.test.Test
import kotlin.test.assertEquals

class ClientHealthTest {
    @Test
    fun `successful clients are preferred and transient failures expire`() {
        var time = 1_000L
        val health = ClientHealth { time }
        val clients = listOf("first", "second")
        health.success("second")
        assertEquals(listOf("second", "first"), health.ordered(clients))
        health.transientFailure("second")
        health.transientFailure("second")
        assertEquals(listOf("first"), health.ordered(clients))
        time += 30_000
        assertEquals(clients, health.ordered(clients))
    }
}
