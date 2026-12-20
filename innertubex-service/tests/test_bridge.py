import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import innertube_bridge as bridge


def item(video_id, title="Song"):
    return {"musicResponsiveListItemRenderer": {
        "playlistItemData": {"videoId": video_id},
        "flexColumns": [{"musicResponsiveListItemFlexColumnRenderer": {"text": {"simpleText": label}}}
                        for label in [title, "Artist • Album", "3:42"]],
        "thumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [{"url": "https://example.com/art.jpg"}]}}},
    }}


class BridgeTest(unittest.TestCase):
    def test_normalizes_and_deduplicates(self):
        tracks = bridge.normalize_tracks({"contents": [item("40Ds15HK3Io"), item("40Ds15HK3Io"), item("bad")]})
        self.assertEqual(len(tracks), 1)
        self.assertEqual(tracks[0]["artist"], "Artist")
        self.assertEqual(tracks[0]["durationSeconds"], 222)
        self.assertEqual(tracks[0]["id"], "40Ds15HK3Io")

    @patch.object(bridge, "InnerTube")
    def test_restricted_player_response_is_not_returned(self, client):
        client.return_value.player.return_value = {"playabilityStatus": {"status": "LOGIN_REQUIRED"}}
        self.assertEqual(bridge.run({"operation": "player", "videoId": "40Ds15HK3Io"}), {})
        client.return_value.adaptor.session.close.assert_called_once()

    @patch.object(bridge, "InnerTube")
    def test_only_direct_audio_formats_are_returned(self, client):
        client.return_value.player.return_value = {"playabilityStatus": {"status": "OK"}, "streamingData": {
            "adaptiveFormats": [{"url": "https://example.com/audio", "mimeType": "audio/mp4", "bitrate": 100},
                                {"signatureCipher": "x", "mimeType": "audio/mp4"},
                                {"url": "https://example.com/video", "mimeType": "video/mp4"}]}}
        self.assertEqual(len(bridge.run({"operation": "player", "videoId": "40Ds15HK3Io"})["formats"]), 1)


if __name__ == "__main__":
    unittest.main()
