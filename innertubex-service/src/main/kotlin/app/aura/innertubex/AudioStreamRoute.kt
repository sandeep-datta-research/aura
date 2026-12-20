package app.aura.innertubex

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.header
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.*
import io.ktor.http.content.OutgoingContent
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.utils.io.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Semaphore
import java.net.URI

internal fun approvedMediaUrl(value: String): Boolean = runCatching {
    val url = URI(value)
    url.scheme.equals("https", ignoreCase = true) && url.rawUserInfo == null &&
        (url.port == -1 || url.port == 443) && url.fragment == null &&
        url.host?.lowercase()?.endsWith(".googlevideo.com") == true
}.getOrDefault(false)

internal fun validByteRange(value: String): Boolean =
    value.length <= 80 && Regex("^bytes=(?:[0-9]+-[0-9]*|-[0-9]+)$").matches(value)

// Keep the media request in the same service as extraction. Signed media URLs
// can be bound to the network address that requested them.
private val mediaClient = HttpClient(CIO) {
    followRedirects = false
    install(HttpTimeout) {
        connectTimeoutMillis = 10_000
        requestTimeoutMillis = 600_000
        socketTimeoutMillis = 30_000
    }
}
private val allowedRequestHeaders = setOf("user-agent", "referer", "origin", "accept", "accept-language")
private val resolutionSlots = Semaphore(4)
private val cache = LinkedHashMap<String, Pair<Long, ResolvedAudio>>(128, 0.75f, true)

/** Check that a resolved track can actually serve audio before selecting it. */
internal suspend fun canPlayAudio(audio: ResolvedAudio): Boolean {
    if (!approvedMediaUrl(audio.audioUrl)) return false
    return kotlinx.coroutines.withTimeoutOrNull(5_000) {
        try {
            mediaClient.prepareGet(audio.audioUrl) {
                audio.headers.forEach { (key, value) ->
                    if (key.lowercase() in allowedRequestHeaders) header(key, value)
                }
                header(HttpHeaders.Range, "bytes=0-1023")
            }.execute { response ->
                val type = response.headers[HttpHeaders.ContentType]?.substringBefore(';')?.lowercase()
                (response.status == HttpStatusCode.OK || response.status == HttpStatusCode.PartialContent) &&
                    (type == null || type.startsWith("audio/") || type == "application/octet-stream")
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            false
        }
    } ?: false
}

private fun cachedAudio(id: String): ResolvedAudio? = synchronized(cache) {
    val entry = cache[id] ?: return@synchronized null
    if (entry.first <= System.currentTimeMillis()) { cache.remove(id); null } else entry.second
}

private fun cacheAudio(id: String, audio: ResolvedAudio) = synchronized(cache) {
    cache[id] = (System.currentTimeMillis() + 30_000L) to audio
    while (cache.size > 128) cache.remove(cache.keys.first())
}

private fun invalidateAudio(id: String) = synchronized(cache) { cache.remove(id) }

internal fun Route.installAudioStreamRoute(
    authorized: (ApplicationCall) -> Boolean,
    validId: (String) -> Boolean,
    resolve: suspend (String) -> ResolvedAudio?,
) {
    get("/v1/stream/{videoId}") {
        if (!authorized(call)) {
            call.respond(HttpStatusCode.Unauthorized)
            return@get
        }
        val id = call.parameters["videoId"].orEmpty()
        val range = call.request.headers[HttpHeaders.Range]
        if (!validId(id) || (range != null && !validByteRange(range))) {
            call.respond(HttpStatusCode.BadRequest)
            return@get
        }
        var responding = false
        try {
            val stream = cachedAudio(id) ?: run {
                if (!resolutionSlots.tryAcquire()) {
                    call.respond(HttpStatusCode.ServiceUnavailable)
                    return@get
                }
                try {
                    resolve(id)?.also { if (approvedMediaUrl(it.audioUrl)) cacheAudio(id, it) }
                } finally {
                    resolutionSlots.release()
                }
            }
            if (stream == null || !approvedMediaUrl(stream.audioUrl)) {
                call.respond(HttpStatusCode.NotFound)
                return@get
            }
            mediaClient.prepareGet(stream.audioUrl) {
                stream.headers.forEach { (key, value) ->
                    if (key.lowercase() in allowedRequestHeaders) header(key, value)
                }
                if (range != null) header(HttpHeaders.Range, range)
            }.execute { upstream ->
                if (upstream.status != HttpStatusCode.OK && upstream.status != HttpStatusCode.PartialContent) {
                    invalidateAudio(id)
                    call.respond(if (upstream.status == HttpStatusCode.RequestedRangeNotSatisfiable)
                        HttpStatusCode.RequestedRangeNotSatisfiable else HttpStatusCode.BadGateway)
                    return@execute
                }
                val type = upstream.headers[HttpHeaders.ContentType]?.let {
                    runCatching { ContentType.parse(it) }.getOrNull()
                } ?: ContentType.Application.OctetStream
                val length = upstream.headers[HttpHeaders.ContentLength]?.toLongOrNull()?.takeIf { it >= 0 }
                val channel = upstream.bodyAsChannel()
                responding = true
                call.respond(object : OutgoingContent.WriteChannelContent() {
                    override val status = upstream.status
                    override val contentType = type
                    override val contentLength = length
                    override val headers = Headers.build {
                        for (name in listOf(HttpHeaders.ContentRange, HttpHeaders.AcceptRanges)) {
                            upstream.headers[name]?.let { append(name, it) }
                        }
                        append(HttpHeaders.CacheControl, "no-store")
                    }
                    override suspend fun writeTo(channelOut: ByteWriteChannel) {
                        channel.copyTo(channelOut)
                    }
                })
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            System.err.println("InnerTubeX stream failed (${error::class.simpleName})")
            if (!responding) call.respond(HttpStatusCode.BadGateway)
        }
    }
}
