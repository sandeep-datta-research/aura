package app.aura.innertubex

/** Tracks transient failures of public fallback clients within this process. */
internal class ClientHealth(private val now: () -> Long = System::currentTimeMillis) {
    private data class Health(var failures: Int = 0, var retryAt: Long = 0, var lastSuccess: Long = 0)
    private val clients = mutableMapOf<String, Health>()

    @Synchronized
    fun ordered(names: List<String>): List<String> {
        val time = now()
        return names.filter { (clients[it]?.retryAt ?: 0) <= time }
            .sortedByDescending { clients[it]?.lastSuccess ?: 0 }
    }

    @Synchronized
    fun success(name: String) {
        clients[name] = Health(lastSuccess = now())
    }

    @Synchronized
    fun transientFailure(name: String) {
        val health = clients.getOrPut(name) { Health() }
        health.failures++
        if (health.failures >= 2) {
            health.retryAt = now() + 30_000
            health.failures = 0
            health.lastSuccess = 0
        }
    }
}
