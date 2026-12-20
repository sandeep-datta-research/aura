package app.aura.innertubex

import com.metrolist.innertubex.InnerTube
import com.metrolist.innertubex.cipher.PlayerConfigRepository
import com.metrolist.innertubex.cipher.RemotePlayerConfigStore
import com.metrolist.innertubex.cipher.YouTubeCipherService
import com.metrolist.innertubex.extraction.AudioQuality
import com.metrolist.innertubex.extraction.ContentHints
import com.metrolist.innertubex.extraction.InnerTubeExtractor
import com.metrolist.innertubex.models.YouTubeClient
import com.metrolist.innertubex.models.response.PlayerResponse
import com.metrolist.innertubex.extraction.StreamResolveException
import com.metrolist.innertubex.extraction.YtConfigParserImpl
import com.metrolist.innertubex.pages.SearchFilter
import com.metrolist.innertubex.pages.SongItem
import com.metrolist.innertubex.pages.lyricsForVideo
import com.metrolist.innertubex.pages.searchPage
import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO as ClientCIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.call.body
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.CancellationException
import io.ktor.server.application.*
import io.ktor.server.cio.*
import io.ktor.server.engine.*
import io.ktor.server.plugins.contentnegotiation.*
import io.ktor.server.response.*
import io.ktor.server.request.*
import io.ktor.server.routing.*
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.contentOrNull

@Serializable
data class MusicTrack(
    val id: String,
    val title: String,
    val artist: String,
    val album: String? = null,
    val artworkUrl: String? = null,
    val durationSeconds: Int = 0,
    val externalUrl: String,
)

@Serializable
data class SearchResponse(
    val tracks: List<MusicTrack>,
    val provider: String = "innertubex",
    val artists: List<String> = emptyList(),
    val albums: List<String> = emptyList(),
    val playlists: List<String> = emptyList(),
)

@Serializable
data class LyricsResponse(
    val videoId: String,
    val lyrics: String?,
)

@Serializable
data class ExtractResponse(
    val audioUrl: String,
    val headers: Map<String, String>,
    val mimeType: String?,
    val expiresAt: String?,
)

private val jsonConfig = Json { ignoreUnknownKeys = true; explicitNulls = false }
private val serviceToken = System.getenv("INNERTUBEX_SERVICE_TOKEN")
    ?.trim()
    ?.also { require(it.toByteArray(Charsets.UTF_8).size >= 32) {
        "INNERTUBEX_SERVICE_TOKEN must contain at least 32 bytes"
    } }
    ?: error("INNERTUBEX_SERVICE_TOKEN must be configured")

private val httpClient = HttpClient(ClientCIO) {
    install(HttpTimeout) {
        connectTimeoutMillis = 10_000
        requestTimeoutMillis = 35_000
        socketTimeoutMillis = 35_000
    }
}
private val innerTube = InnerTube(httpClient)
private val playerConfigStore = RemotePlayerConfigStore(
    httpClient = httpClient,
    repository = PlayerConfigRepository.disabled(),
)
private val cipherService = YouTubeCipherService(httpClient, playerConfigStore)
private val extractor = InnerTubeExtractor(
    configParser = YtConfigParserImpl(
        httpClient = httpClient,
        innerTube = innerTube,
        remotePlayerConfigStore = playerConfigStore,
        cipherService = cipherService,
    ),
    cipherService = cipherService,
    innerTube = innerTube,
)

private fun ApplicationCall.isAuthorized(): Boolean {
    return ServiceAuth.isAuthorized(serviceToken, request.headers["X-InnerTubeX-Service-Token"])
}

private fun validVideoId(value: String): Boolean = Regex("^[A-Za-z0-9_-]{11}$").matches(value)

internal data class ResolvedAudio(val audioUrl: String, val headers: Map<String, String>, val mimeType: String?, val expiresAt: String?)
private val classicHealth = ClientHealth()
private val classicClients = listOf(YouTubeClient.IOS, YouTubeClient.ANDROID_VR_1_65_10)
private data class ClassicAttempt(val audio: ResolvedAudio? = null, val transientFailure: Boolean = false)

private suspend fun pythonAudio(videoId: String): ResolvedAudio? {
    val response = PythonInnerTube.request("player", videoId) ?: return null
    return (response["formats"] as? JsonArray).orEmpty().mapNotNull { entry ->
        val format = entry as? JsonObject ?: return@mapNotNull null
        val url = format["url"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
        val mime = format["mimeType"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
        if (!approvedMediaUrl(url) || !mime.startsWith("audio/") || Regex("[?&]n=").containsMatchIn(url)) return@mapNotNull null
        (format["bitrate"]?.jsonPrimitive?.intOrNull ?: 0) to ResolvedAudio(url, emptyMap(), mime, null)
    }.maxByOrNull { it.first }?.second
}

// A limited fallback for public, directly playable formats. Never return a
// restricted response, ciphered URL, or a format requiring another protocol.
private suspend fun classicAudio(videoId: String): ResolvedAudio? {
    val names = classicHealth.ordered(classicClients.map { it.clientName })
    for (name in names) {
        val client = classicClients.first { it.clientName == name }
        val attempt = withTimeoutOrNull(4_000) {
            try {
                val response = innerTube.player(client, videoId)
                if (!response.status.isSuccess()) return@withTimeoutOrNull ClassicAttempt(
                    transientFailure = response.status.value == 429 || response.status.value >= 500,
                )
                val player = response.body<PlayerResponse>()
                if (player.playabilityStatus.status != "OK") return@withTimeoutOrNull ClassicAttempt()
                val format = player.streamingData?.adaptiveFormats.orEmpty().filter {
                    it.isAudio && it.mimeType.startsWith("audio/") && it.url?.let(::approvedMediaUrl) == true &&
                        it.signatureCipher.isNullOrBlank() && it.cipher.isNullOrBlank() &&
                        !Regex("[?&]n=").containsMatchIn(it.url.orEmpty())
                }.maxByOrNull { it.averageBitrate ?: it.bitrate } ?: return@withTimeoutOrNull ClassicAttempt()
                ClassicAttempt(ResolvedAudio(format.url!!, mapOf("User-Agent" to client.userAgent), format.mimeType, null))
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                ClassicAttempt(transientFailure = true)
            }
        }
        if (attempt == null || attempt.transientFailure) classicHealth.transientFailure(name)
        else if (attempt.audio != null) {
            if (canPlayAudio(attempt.audio)) {
                classicHealth.success(name)
                return attempt.audio
            }
        }
    }
    return null
}

private suspend fun resolveAudio(videoId: String): ResolvedAudio? {
    val hints = ContentHints(wantVideo = false).withStreamCapabilities(allowHls = false, allowSabr = false)
    suspend fun extractQuality(quality: AudioQuality): ResolvedAudio? {
        val stream = try {
            extractor.extract(videoId = videoId, hints = hints, audioQuality = quality)
        } catch (error: StreamResolveException) {
            if (error.reason in setOf(StreamResolveException.Reason.NETWORK,
                    StreamResolveException.Reason.NO_PLAYABLE_STREAM, StreamResolveException.Reason.UNAVAILABLE)) return null
            throw error
        }
        return stream?.let { ResolvedAudio(it.audioUrl, it.headers, it.mimeType, it.expiresAt?.toString()) }
            ?.takeIf { canPlayAudio(it) }
    }
    extractQuality(AudioQuality.HIGH)?.let { return it }
    pythonAudio(videoId)?.takeIf { canPlayAudio(it) }?.let { return it }
    classicAudio(videoId)?.let { return it }
    return extractQuality(AudioQuality.LOW)
}

fun main() {
    val port = System.getenv("PORT")?.toIntOrNull() ?: 8080
    embeddedServer(CIO, host = "0.0.0.0", port = port, module = Application::module).start(wait = true)
}

fun Application.module() {
    install(ContentNegotiation) { json(jsonConfig) }

    routing {
        installAudioStreamRoute(
            authorized = { it.isAuthorized() },
            validId = ::validVideoId,
            resolve = ::resolveAudio,
        )
        get("/healthz") {
            call.respond(mapOf("status" to "ok", "provider" to "youtube_music"))
        }

        get("/v1/search") {
            if (!call.isAuthorized()) {
                call.respond(HttpStatusCode.Unauthorized)
                return@get
            }
            val query = call.request.queryParameters["q"]?.trim()?.take(120).orEmpty()
            if (query.isBlank()) {
                call.respond(HttpStatusCode.BadRequest, mapOf("error" to "Query is required"))
                return@get
            }
            try {
                val python = PythonInnerTube.request("search", query)
                val pythonTracks = python?.get("tracks") as? JsonArray
                if (pythonTracks != null && pythonTracks.isNotEmpty()) {
                    val tracks = jsonConfig.decodeFromString<List<MusicTrack>>(pythonTracks.toString())
                    call.respond(SearchResponse(tracks = tracks, provider = "innertube-python"))
                    return@get
                }
                val page = innerTube.searchPage(query, SearchFilter.SONGS)
                val tracks = page.items.filterIsInstance<SongItem>().take(25).map { song ->
                    MusicTrack(
                        id = song.id,
                        title = song.title,
                        artist = song.artists.joinToString(", ") { it.name }.ifBlank { "YouTube Music" },
                        album = song.album?.name,
                        artworkUrl = song.thumbnail,
                        durationSeconds = song.durationSeconds ?: 0,
                        externalUrl = "https://music.youtube.com/watch?v=${song.id}",
                    )
                }
                call.respond(SearchResponse(tracks = tracks))
            } catch (error: Exception) {
                call.application.log.warn("InnerTubeX search failed", error)
                call.respond(HttpStatusCode.BadGateway, mapOf("error" to "YouTube Music search is temporarily unavailable"))
            }
        }

        get("/v1/lyrics/{videoId}") {
            if (!call.isAuthorized()) {
                call.respond(HttpStatusCode.Unauthorized)
                return@get
            }
            val videoId = call.parameters["videoId"].orEmpty()
            if (!validVideoId(videoId)) {
                call.respond(HttpStatusCode.BadRequest, mapOf("error" to "Invalid video ID"))
                return@get
            }
            try {
                val lyrics = innerTube.lyricsForVideo(videoId)?.text
                call.respond(LyricsResponse(videoId, lyrics))
            } catch (error: Exception) {
                call.application.log.warn("InnerTubeX lyrics lookup failed", error)
                call.respond(HttpStatusCode.BadGateway, mapOf("error" to "Lyrics lookup failed"))
            }
        }

        get("/v1/extract/{videoId}") {
            if (!call.isAuthorized()) {
                call.respond(HttpStatusCode.Unauthorized)
                return@get
            }
            val videoId = call.parameters["videoId"].orEmpty()
            if (!validVideoId(videoId)) {
                call.respond(HttpStatusCode.BadRequest, mapOf("error" to "Invalid video ID"))
                return@get
            }
            try {
                val stream = resolveAudio(videoId)
                if (stream == null) {
                    call.respond(HttpStatusCode.NotFound, mapOf("error" to "No playable audio stream was found"))
                    return@get
                }
                call.respond(
                    ExtractResponse(
                        audioUrl = stream.audioUrl,
                        headers = stream.headers,
                        mimeType = stream.mimeType,
                        expiresAt = stream.expiresAt?.toString(),
                    ),
                )
            } catch (error: Exception) {
                val reason = (error as? StreamResolveException)?.reason?.name
                    ?: error::class.simpleName
                    ?: "UnknownException"
                val causes = generateSequence(error as Throwable?) { it.cause }
                    .take(5).joinToString(",") { it::class.simpleName ?: "UnknownException" }
                val httpStatus = generateSequence(error as Throwable?) { it.cause }
                    .take(5).mapNotNull { Regex("HTTP ([1-5][0-9]{2})").find(it.message.orEmpty())?.groupValues?.get(1) }
                    .firstOrNull().orEmpty()
                val attempts = (error as? StreamResolveException)?.diagnostics?.attempts.orEmpty()
                    .takeLast(12).joinToString(",") { "${it.clientName}:${it.outcome}" }
                System.err.println("InnerTubeX extraction failed ($reason)")
                call.respond(HttpStatusCode.BadGateway, mapOf("error" to "Audio extraction failed", "reason" to reason, "causes" to causes, "httpStatus" to httpStatus, "attempts" to attempts))
            }
        }
    }
}
