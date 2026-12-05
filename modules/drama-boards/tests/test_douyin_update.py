import importlib.util
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "douyin_update.py"
spec = importlib.util.spec_from_file_location("douyin_update", SCRIPT)
assert spec and spec.loader
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

BEIJING = timezone(timedelta(hours=8))


def series(sid, name, hot=None, play=1000, collect=10):
    row = {
        "series_id": sid,
        "series_name": name,
        "stats": {"play_vv": play, "collect_vv": collect, "total_episode": 8},
        "share_info": {"share_url": f"https://www.iesdouyin.com/share/playlet/detail/{sid}/?object_id={sid}"},
        "cover_url": {"url_list": ["https://p3-sign.douyinpic.com/obj/example.jpg"]},
        "desc": f"{name}的简介",
        "author": {"nickname": "账号"},
    }
    if hot is not None:
        row["hot_value"] = hot
    return row


def payloads(hot_n=9, new_n=6, extra=True):
    hot = {"status_code": 0, "series_infos": [series(f"74478400669378171{i:02d}", f"热门{i}", 1000 - i, play=5000 + i) for i in range(hot_n)]}
    newest = {"status_code": 0, "series_infos": [series(f"74663676835927183{i:02d}", "《昭世录》" if i == 0 else f"最新{i}", 40 - i) for i in range(new_n)]}
    suggestion = {
        "status_code": 0,
        "has_more": 1,
        "series_infos": [
            series("7375018603420878859", "短剧 · 金猪玉叶"),
            series("7355027637057620009", "短剧 · 你是我的蓄谋已久"),
        ],
    }
    topic_series = [series("7375018603420878859", "短剧 · 金猪玉叶")]
    if extra:
        topic_series.append(series("7367693379716515850", "短剧 · 重启灿烂人生"))
    topics = {"status_code": 0, "has_more": 0, "series_topic_cards": [{"topic_name": "六月好剧安利", "series_infos": topic_series}]}
    return hot, newest, suggestion, topics


class DouyinUpdateTest(unittest.TestCase):
    def test_caps_and_does_not_invent_heat_or_follow_pages(self):
        calls = []

        def fetch(url):
            calls.append(url)
            hot, newest, suggestion, topics = payloads()
            if "billboard_type=1" in url:
                return hot
            if "billboard_type=2" in url:
                return newest
            if "suggestion" in url:
                return suggestion
            if "topic/cards" in url:
                return topics
            raise AssertionError(url)

        observation = mod.collect(fetch)
        self.assertEqual(len(calls), 4)
        self.assertTrue(all("cursor=0" in url or "billboard" in url for url in calls))
        self.assertFalse(any("watched" in url or "X-Bogus" in url or "msToken" in url for url in calls))
        self.assertEqual(len(observation["hot"]), 7)
        self.assertEqual(len(observation["newest"]), 4)
        self.assertEqual(observation["newest"][0]["title"], "《昭世录》")
        suggested = next(row for row in observation["suggestion"] if row["id"] == "7375018603420878859")
        self.assertIsNone(suggested["hot_value"])
        self.assertEqual(observation["hot"][0]["hot_rank"], 1)
        self.assertTrue(observation["hot"][0]["share_url"].startswith("https://www.iesdouyin.com/"))

    def test_library_updates_fields_and_appends_only_real_points(self):
        hot, newest, suggestion, topics = payloads()

        def fetch_factory(hot_body):
            def fetch(url):
                if "billboard_type=1" in url:
                    return hot_body
                if "billboard_type=2" in url:
                    return newest
                if "suggestion" in url:
                    return suggestion
                return topics
            return fetch

        first_at = datetime(2026, 12, 5, 9, 0, tzinfo=BEIJING)
        second_at = datetime(2026, 12, 5, 14, 0, tzinfo=BEIJING)
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            mod.run(fetch_factory(hot), dest, first_at)
            catalog = json.loads((dest / "catalog.json").read_text())
            history = json.loads((dest / "history.json").read_text())
            sid = "7447840066937817100"
            self.assertEqual(catalog["series"][sid]["title"], "热门0")
            self.assertEqual(catalog["series"][sid]["hot_value"], 1000)
            self.assertEqual(len(history["series"][sid]), 1)
            leaf = catalog["series"]["7367693379716515850"]
            self.assertIsNone(leaf["hot_value"])
            self.assertNotIn("hot_value", history["series"]["7367693379716515850"][0])
            snaps = list((dest / "snapshots").glob("*.json"))
            self.assertEqual(len(snaps), 1)
            saved = json.loads(snaps[0].read_text())
            self.assertEqual(saved["hot"][0]["series_id"], sid)
            self.assertEqual(saved["hot"][0]["rank"], 1)
            self.assertEqual(saved["hot"][0]["hot_value"], 1000)

            hotter = dict(hot)
            hotter["series_infos"] = [series(sid, "热门零", 1100, play=9000)] + hot["series_infos"][1:7]
            mod.run(fetch_factory(hotter), dest, second_at)
            catalog = json.loads((dest / "catalog.json").read_text())
            history = json.loads((dest / "history.json").read_text())
            self.assertEqual(catalog["series"][sid]["title"], "热门零")
            self.assertEqual(catalog["series"][sid]["play_vv"], 9000)
            self.assertEqual(catalog["series"][sid]["hot_value"], 1100)
            self.assertEqual([point["at"] for point in history["series"][sid]], [
                first_at.isoformat(timespec="seconds"),
                second_at.isoformat(timespec="seconds"),
            ])
            self.assertEqual(len(history["series"]["7367693379716515850"]), 2)
            self.assertEqual(len(list((dest / "snapshots").glob("*.json"))), 2)

            # A later fetch that drops a series does not invent a point or erase stored fields.
            shrunk = dict(hot)
            shrunk["series_infos"] = hot["series_infos"][1:8]
            third = datetime(2026, 12, 5, 20, 0, tzinfo=BEIJING)
            mod.run(fetch_factory(shrunk), dest, third)
            catalog = json.loads((dest / "catalog.json").read_text())
            history = json.loads((dest / "history.json").read_text())
            self.assertEqual(catalog["series"][sid]["title"], "热门零")
            self.assertIsNone(catalog["series"][sid]["hot_rank"])
            self.assertEqual(len(history["series"][sid]), 2)

    def test_suggestion_and_topics_keep_official_order(self):
        hot, newest, suggestion, topics = payloads()
        later_suggestion = {
            "status_code": 0,
            "series_infos": [
                series("7367693379716515850", "短剧 · 重启灿烂人生"),
                series("7375018603420878859", "短剧 · 金猪玉叶"),
            ],
        }
        later_topics = {
            "status_code": 0,
            "series_topic_cards": [{
                "topic_name": "热烈浪漫夏日剧场",
                "series_infos": [
                    series("7355027637057620009", "短剧 · 你是我的蓄谋已久"),
                    series("7375018603420878859", "短剧 · 金猪玉叶"),
                ],
            }],
        }

        def fetch(url, suggestion_body, topics_body):
            if "billboard_type=1" in url:
                return hot
            if "billboard_type=2" in url:
                return newest
            if "suggestion" in url:
                return suggestion_body
            if "topic/cards" in url:
                return topics_body
            raise AssertionError(url)

        first_at = datetime(2026, 12, 5, 9, 0, tzinfo=BEIJING)
        second_at = datetime(2026, 12, 5, 14, 0, tzinfo=BEIJING)
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            mod.run(lambda url: fetch(url, suggestion, topics), dest, first_at)
            catalog = json.loads((dest / "catalog.json").read_text())
            self.assertEqual(catalog["suggestion"], ["7375018603420878859", "7355027637057620009"])
            self.assertEqual(catalog["topics"], [{
                "name": "六月好剧安利",
                "series": ["7375018603420878859", "7367693379716515850"],
            }])
            self.assertNotIn(hot["series_infos"][0]["series_id"], catalog["suggestion"])
            snap = json.loads(next((dest / "snapshots").glob("*.json")).read_text())
            self.assertEqual([row["series_id"] for row in snap["suggestion"]], catalog["suggestion"])
            self.assertNotIn("rank", snap["suggestion"][0])
            self.assertEqual(snap["topics"][0]["name"], "六月好剧安利")

            mod.run(lambda url: fetch(url, later_suggestion, later_topics), dest, second_at)
            catalog = json.loads((dest / "catalog.json").read_text())
            self.assertEqual(catalog["suggestion"], ["7367693379716515850", "7375018603420878859"])
            self.assertEqual([card["name"] for card in catalog["topics"]], ["热烈浪漫夏日剧场"])
            self.assertEqual(catalog["topics"][0]["series"], ["7355027637057620009", "7375018603420878859"])
            self.assertIn("六月好剧安利", catalog["series"]["7375018603420878859"]["topics"])


if __name__ == "__main__":
    unittest.main()
