package app.aura.innertubex

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Semaphore
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.concurrent.TimeUnit

/** Runs the Python client with bounded lifetime and output. Responses may contain signed URLs. */
internal object PythonInnerTube {
    private val json = Json { ignoreUnknownKeys = true }
    private val slots = Semaphore(3)

    suspend fun request(operation: String, value: String): JsonObject? = withContext(Dispatchers.IO) {
        if (!slots.tryAcquire()) return@withContext null
        try { coroutineScope {
            val process = try {
                ProcessBuilder("python3", "/app/innertube_bridge.py")
                    .redirectError(ProcessBuilder.Redirect.DISCARD).start()
            } catch (_: java.io.IOException) {
                return@coroutineScope null
            }
            try {
                val output = async(Dispatchers.IO) { process.inputStream.readNBytes(131_073) }
                val request = buildJsonObject {
                    put("operation", operation)
                    put(if (operation == "search") "query" else "videoId", value)
                }
                process.outputStream.bufferedWriter().use { it.write(request.toString()) }
                if (!process.waitFor(12, TimeUnit.SECONDS) || process.exitValue() != 0) {
                    process.destroyForcibly()
                    return@coroutineScope null
                }
                val bytes = output.await()
                if (bytes.size > 131_072) null else runCatching {
                    json.decodeFromString<JsonObject>(bytes.toString(Charsets.UTF_8))
                }.getOrNull()
            } catch (_: java.io.IOException) {
                null
            } finally {
                if (process.isAlive) process.destroyForcibly()
            }
        } } finally { slots.release() }
    }
}
