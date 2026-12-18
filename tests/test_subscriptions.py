import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

_TEMP = tempfile.TemporaryDirectory(prefix="nasflow-sub-tests-")
os.environ["NASFLOW_DATA"] = str(Path(_TEMP.name) / "data")
os.environ["NASFLOW_DOWNLOADS"] = str(Path(_TEMP.name) / "downloads")
os.environ["NASFLOW_SUBSCRIPTION_SCHEDULER"] = "0"

from sqlmodel import SQLModel, Session, create_engine  # noqa: E402
from server import main  # noqa: E402


class SubscriptionAdaptationTests(unittest.TestCase):
    def setUp(self):
        self.db = create_engine("sqlite://", connect_args={"check_same_thread": False})
        SQLModel.metadata.create_all(self.db)
        self.engine_patch = patch.object(main, "engine", self.db)
        self.engine_patch.start()

    def tearDown(self):
        self.engine_patch.stop()
        self.db.dispose()

    def test_platform_recognition_covers_x_douyin_toutiao_youtube_bilibili(self):
        self.assertEqual(main.platform_for_url("https://x.com/i/bookmarks"), "x")
        self.assertEqual(main.platform_for_url("https://twitter.com/i/bookmarks"), "x")
        self.assertEqual(main.platform_for_url("https://www.youtube.com/playlist?list=WL"), "youtube")
        self.assertEqual(main.platform_for_url("https://www.douyin.com/user/MS4wLjAB"), "douyin")
        self.assertEqual(main.platform_for_url("https://www.toutiao.com/c/user/token/abc/"), "toutiao")
        self.assertEqual(main.platform_for_url("https://space.bilibili.com/12345"), "bilibili")

    def test_cookie_file_mirrors_x_douyin_and_toutiao_domains(self):
        payload = main.CookiesPayload(
            rules=[
                main.CookieRule(domain="x.com", cookie="auth_token=tok123; ct0=csrf456"),
                main.CookieRule(domain="douyin.com", cookie="sessionid=dy789"),
                main.CookieRule(domain="toutiao.com", cookie="tt_webid=tt000"),
            ]
        )
        with Session(self.db) as session:
            session.add(main.Setting(key="cookies", value=payload.model_dump_json()))
            session.commit()

        x_path = main.cookie_file_for_url("https://x.com/i/bookmarks")
        self.assertIsNotNone(x_path)
        x_text = x_path.read_text(encoding="utf-8")
        self.assertIn(".x.com\tTRUE\t/\tTRUE\t2147483647\tauth_token\ttok123", x_text)
        self.assertIn(".twitter.com\tTRUE\t/\tTRUE\t2147483647\tauth_token\ttok123", x_text)
        self.assertIn(".twitter.com\tTRUE\t/\tTRUE\t2147483647\tct0\tcsrf456", x_text)

        # Also resolves when URL uses twitter.com
        self.assertIsNotNone(main.cookie_file_for_url("https://twitter.com/i/bookmarks"))

        dy_text = main.cookie_file_for_url("https://v.douyin.com/abc/").read_text(encoding="utf-8")
        self.assertIn(".douyin.com\tTRUE\t/\tTRUE\t2147483647\tsessionid\tdy789", dy_text)
        self.assertIn(".iesdouyin.com\tTRUE\t/\tTRUE\t2147483647\tsessionid\tdy789", dy_text)

        tt_text = main.cookie_file_for_url("https://m.toutiao.com/is/xyz/").read_text(encoding="utf-8")
        self.assertIn(".toutiao.com\tTRUE\t/\tTRUE\t2147483647\ttt_webid\ttt000", tt_text)
        self.assertIn(".snssdk.com\tTRUE\t/\tTRUE\t2147483647\ttt_webid\ttt000", tt_text)

    def test_x_bookmarks_build_command_applies_lookback_filter_and_range(self):
        from gallery_dl import util

        sub = main.Subscription(name="X 收藏", url="https://x.com/i/bookmarks", lookback_days=30)
        with Session(self.db) as session:
            session.add(sub)
            session.commit()
            sub_id = sub.id

        task = main.Task(url=sub.url, engine="gallery-dl", subscription_id=sub_id, folder="订阅")
        with patch.object(main, "cookie_file_for_url", return_value=Path("cookies.txt")), \
             patch.object(main, "configured_proxy", return_value=None):
            cmd, _ = main.build_command(task)

        self.assertIn("gallery_dl", cmd)
        self.assertIn("--download-archive", cmd)
        self.assertIn("--range", cmd)
        self.assertIn("--filter", cmd)
        expr = cmd[cmd.index("--filter") + 1]
        fn = util.compile_filter(expr)
        self.assertTrue(fn({"date": datetime.now(timezone.utc).replace(tzinfo=None)}))
        self.assertFalse(fn({"date": datetime(2020, 1, 1)}))
        self.assertTrue(fn({}))

        # lookback_days=0 disables date filter while keeping bounded scan range
        with Session(self.db) as session:
            stored = session.get(main.Subscription, sub_id)
            stored.lookback_days = 0
            session.add(stored)
            session.commit()
        with patch.object(main, "cookie_file_for_url", return_value=None), \
             patch.object(main, "configured_proxy", return_value=None):
            cmd_all, _ = main.build_command(task)
        self.assertIn("--range", cmd_all)
        self.assertNotIn("--filter", cmd_all)

    def test_youtube_douyin_toutiao_subscriptions_apply_dateafter(self):
        for name, url in (
            ("YT 稍后再看", "https://www.youtube.com/playlist?list=WL"),
            ("抖音主页", "https://www.douyin.com/user/demo"),
            ("头条作者", "https://www.toutiao.com/c/user/token/demo/"),
        ):
            sub = main.Subscription(name=name, url=url, lookback_days=7)
            with Session(self.db) as session:
                session.add(sub)
                session.commit()
                sub_id = sub.id
            task = main.Task(url=url, engine=main.choose_engine(url, "auto"), subscription_id=sub_id, folder="订阅")
            with patch.object(main, "cookie_file_for_url", return_value=None), \
                 patch.object(main, "configured_proxy", return_value=None):
                cmd, _ = main.build_command(task)
            self.assertIn("yt_dlp", cmd)
            self.assertIn("--dateafter", cmd)
            self.assertIn("--playlist-end", cmd)
            self.assertIn("--download-archive", cmd)
            if "douyin.com" in url:
                self.assertIn("--plugin-dirs", cmd)

    def test_parse_gallery_entries_deduplicates_x_tweets(self):
        raw = json.dumps([
            [2, {"tweet_id": "1001", "author": {"name": "alice"}, "content": "第一个视频帖子"}],
            [3, "https://video.twimg.com/1.mp4", {"tweet_id": "1001", "author": {"name": "alice"}, "content": "第一个视频帖子"}],
            [3, "https://pbs.twimg.com/2.jpg", {"tweet_id": "1002", "author": {"name": "bob"}, "content": "第二条收藏\n换行说明"}],
        ])
        entries = main.parse_gallery_entries(raw)
        self.assertEqual(len(entries), 2)
        self.assertEqual(entries[0].url, "https://x.com/alice/status/1001")
        self.assertEqual(entries[1].title, "第二条收藏 换行说明")

    def test_scheduler_triggers_only_due_enabled_idle_subscriptions(self):
        now = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
        due_x = main.Subscription(
            name="X 收藏",
            url="https://x.com/i/bookmarks",
            enabled=True,
            interval_minutes=60,
            lookback_days=30,
            last_checked_at=now - timedelta(minutes=90),
        )
        not_due = main.Subscription(
            name="YT 频道",
            url="https://www.youtube.com/@demo",
            enabled=True,
            interval_minutes=360,
            last_checked_at=now - timedelta(minutes=30),
        )
        paused = main.Subscription(
            name="已暂停抖音",
            url="https://www.douyin.com/user/demo",
            enabled=False,
            interval_minutes=60,
            last_checked_at=now - timedelta(hours=5),
        )
        blocked_platform = main.Subscription(
            name="头条源",
            url="https://www.toutiao.com/c/user/demo/",
            enabled=True,
            interval_minutes=60,
            last_checked_at=now - timedelta(hours=5),
        )
        with Session(self.db) as session:
            for item in (due_x, not_due, paused, blocked_platform):
                session.add(item)
            session.add(
                main.Setting(
                    key="subscription_platforms",
                    value=main.PlatformSyncPayload(enabled={"x": True, "toutiao": False}).model_dump_json(),
                )
            )
            session.commit()
            due_x_id = due_x.id

        with patch.object(main, "dispatch") as mock_dispatch:
            created = main.run_due_subscriptions(now=now)
            self.assertEqual(len(created), 1)
            self.assertEqual(created[0].subscription_id, due_x_id)
            mock_dispatch.assert_called_once_with(created[0].id)

            # Running again while task is still queued must NOT duplicate
            created_again = main.run_due_subscriptions(now=now + timedelta(hours=2))
            self.assertEqual(created_again, [])


if __name__ == "__main__":
    unittest.main()
