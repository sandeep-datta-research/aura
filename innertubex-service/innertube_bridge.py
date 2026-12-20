"""One-request JSON bridge to the Python innertube client. Never log responses."""
import json
import re
import sys

from innertube import InnerTube

VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def text(value):
    if not isinstance(value, dict):
        return ""
    return value.get("simpleText") or "".join(
        run.get("text", "") for run in value.get("runs", []) if isinstance(run, dict)
    )


def duration_seconds(labels):
    for label in reversed(labels[2:]):
        if re.fullmatch(r"\d{1,2}:\d{2}(?::\d{2})?", label):
            total = 0
            for part in label.split(":"):
                total = total * 60 + int(part)
            return total
    return 0


def renderers(value):
    if isinstance(value, dict):
        if "musicResponsiveListItemRenderer" in value:
            yield value["musicResponsiveListItemRenderer"]
        for child in value.values():
            yield from renderers(child)
    elif isinstance(value, list):
        for child in value:
            yield from renderers(child)


def normalize_tracks(data):
    tracks, seen = [], set()
    for item in renderers(data):
        video_id = item.get("playlistItemData", {}).get("videoId", "")
        if not VIDEO_ID.fullmatch(video_id) or video_id in seen:
            continue
        columns = item.get("flexColumns", [])
        labels = [text(c.get("musicResponsiveListItemFlexColumnRenderer", {}).get("text", {})) for c in columns]
        if not labels or not labels[0]:
            continue
        thumbs = item.get("thumbnail", {}).get("musicThumbnailRenderer", {}).get("thumbnail", {}).get("thumbnails", [])
        artwork = next((t.get("url") for t in reversed(thumbs) if str(t.get("url", "")).startswith("https://")), None)
        seen.add(video_id)
        tracks.append({"id": video_id, "title": labels[0], "artist": labels[1].split(" • ")[0] if len(labels) > 1 else "YouTube Music",
                       "durationSeconds": duration_seconds(labels),
                       "artworkUrl": artwork, "externalUrl": f"https://music.youtube.com/watch?v={video_id}"})
        if len(tracks) == 25:
            break
    return tracks


def run(message):
    client = InnerTube("IOS" if message.get("operation") == "player" else "WEB_REMIX")
    client.adaptor.session.timeout = 8.0
    try:
        if message.get("operation") == "search":
            query = str(message.get("query", "")).strip()[:120]
            if not query:
                return {}
            # YouTube Music's song filter.
            return {"tracks": normalize_tracks(client.search(query, params="EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"))}
        if message.get("operation") == "player":
            video_id = message.get("videoId", "")
            if not isinstance(video_id, str) or not VIDEO_ID.fullmatch(video_id):
                return {}
            result = client.player(video_id)
            if result.get("playabilityStatus", {}).get("status") != "OK":
                return {}
            # Return only direct audio formats provided for this public response.
            formats = result.get("streamingData", {}).get("adaptiveFormats", [])
            audio = [{"url": f["url"], "mimeType": f.get("mimeType", ""), "bitrate": f.get("bitrate", 0)}
                     for f in formats if isinstance(f.get("url"), str) and f.get("mimeType", "").startswith("audio/")
                     and not f.get("signatureCipher") and not f.get("cipher")]
            return {"formats": audio}
        return {}
    finally:
        client.adaptor.session.close()


if __name__ == "__main__":
    try:
        request = json.loads(sys.stdin.read(2048))
        response = run(request) if isinstance(request, dict) else {}
    except Exception:
        response = {}
    sys.stdout.write(json.dumps(response, ensure_ascii=True))
