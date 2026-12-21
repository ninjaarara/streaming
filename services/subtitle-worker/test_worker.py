import unittest
from unittest.mock import patch
import worker


class SubtitleTests(unittest.TestCase):
    def test_empty_block(self):
        data = b"WEBVTT\n\n00:00:00.327 --> 00:00:04.607\n\n00:01:01.200 --> 00:01:03.100\nhello"
        with patch.object(worker, "read", return_value=data):
            self.assertEqual(worker.subtitles("track"), [[61.2, 63.1, "hello"]])

    def test_audio_agreement(self):
        result = worker.segment_offsets([(100, .1), (500, .08)], 1000)
        self.assertEqual(result, {"verified": True, "offset": .09})
        self.assertFalse(worker.segment_offsets([(100, .1), (500, 2)], 1000)["verified"])

    def test_step_change_and_drift(self):
        result = worker.segment_offsets([(100, 1), (300, 1), (450, -7), (600, 3), (900, 3)], 1000)
        self.assertEqual(result["segments"], [[100, 1], [300, 1], [440, 1], [460, 3], [600, 3], [900, 3]])
        drift = [(100, -1), (500, 0), (900, 1)]
        self.assertEqual(worker.segment_offsets(drift, 1000)["segments"], [list(p) for p in drift])

    def test_shift_direction(self):
        cues = [(0, 2, ""), (5, 6, ""), (11, 13, ""), (16, 20, "")]
        bits = "".join("1" if any(a+2 <= i/50 < b+2 for a,b,_ in cues) else "0" for i in range(1500))
        self.assertAlmostEqual(worker.align_sample(bits, cues, 0), 2)

    def test_profile_shared_only_for_same_source(self):
        from unittest.mock import Mock
        cache = Mock()
        stored = {}
        cache.get.side_effect = stored.get
        cache.set.side_effect = lambda key, value, ex: stored.update({key: value})
        segments = [(i, "segment") for i in range(0, 1000, 5)]
        with patch.object(worker, "playlist", return_value=(segments, 1000)) as fetch, patch.object(worker, "pcm", return_value=bytes(640*600)):
            first = worker.source_profile("token", cache, "first")
            self.assertEqual(first, worker.source_profile("new-token", cache, "first"))
            worker.source_profile("other", cache, "second")
            self.assertEqual(fetch.call_count, 2)
            self.assertEqual(len(first[1]), 7)

    def test_reject_translation(self):
        with self.assertRaises(ValueError):
            worker.process({"target": "es"})
