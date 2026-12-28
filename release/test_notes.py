import json
import unittest

import notes

GOOD = """ppt4g 是裝在 Claude 裡的簡報技能，跟它說要做什麼簡報，它就會做出 PowerPoint 檔。這一版修正畫面。

### 這一版有什麼不同

**1. 箭頭看得清楚**

以前斜線會壓在箭頭上，看起來像畫壞了。現在斜線往後退了一點，箭頭完整露出來，你不用改變用法。

### 我需要做什麼？

- **第一次用**：下載。
- **已經在用舊版**：取代。
- **以前做過簡報**：不必理會。
"""
FULL = "# 發行公告\n\n## v10.38：箭頭（2026-12-28）\n\n" + GOOD


class Check(unittest.TestCase):
    def test_good(self):
        self.assertEqual(notes.check(FULL, "v10.38"), [])

    def test_whole_number_version(self):
        text = FULL.replace("v10.38", "v11") + FULL[FULL.index("## v10.38"):]
        self.assertEqual(notes.check(text, "v11"), [])
        self.assertEqual([v for v, *_ in notes.split(text)], ["v11", "v10.38"])
        self.assertEqual(notes.record("## v11（2026-12-28）\n\n新\n\n## v10.39（2026-12-28）\n\n舊\n", "v11"), "新")

    def test_version_must_be_on_top(self):
        self.assertIn("v10.39", notes.check(FULL, "v10.39")[0])
        self.assertIn("空的", notes.check("", "v10.38")[0])

    def test_missing_parts(self):
        for cut in ("### 這一版有什麼不同", "### 我需要做什麼？", "**第一次用**", "**已經在用舊版**", "**以前做過簡報**", "**1. 箭頭看得清楚**"):
            self.assertTrue(notes.check(FULL.replace(cut, ""), "v10.38"), cut)
        self.assertTrue(notes.lacking(None, GOOD))
        self.assertTrue(notes.lacking("箭頭", GOOD[GOOD.index("###"):]))

    def test_too_short(self):
        self.assertTrue(notes.check(FULL.replace("以前斜線會壓在箭頭上，看起來像畫壞了。", "").replace("，箭頭完整露出來，你不用改變用法", ""), "v10.38"))

    def test_jargon(self):
        for word in ("PR", "渲染", "token"):
            self.assertIn(word, notes.check(FULL.replace("畫壞了", f"畫壞了 {word}"), "v10.38")[0])
        self.assertEqual(notes.check(FULL.replace("畫壞了", "畫壞了 PROMPT `token`"), "v10.38"), [])


ENTRY = """## 公告

以前斜線會壓在箭頭上，看起來像畫壞了。現在箭頭完整露出來，你不用改變用法，新做的圖就會是新的樣子。

## 技術紀錄

改了什麼：把線往後移，箭頭前面留一段空間。驗證：完整測試與看圖。限制：沒有用 PowerPoint 開過，也沒有自動測試。
"""


class Entry(unittest.TestCase):
    def test_good(self):
        self.assertEqual(notes.lacking_entry(ENTRY), [])
        news = notes.sections(ENTRY)[0]
        self.assertEqual(notes.lacking_entry(ENTRY.replace(news, "不放公告")), [])

    def test_bad(self):
        news, tech = notes.sections(ENTRY)
        for bad in ("", ENTRY.replace("## 公告", ""), ENTRY.replace("## 技術紀錄", ""), ENTRY.replace(tech, "改好了"), ENTRY.replace(news, ""),
                    ENTRY.replace(news, "修好了"), ENTRY.replace("以前", ""), ENTRY.replace("現在", ""), ENTRY.replace("畫壞了", "渲染壞了")):
            self.assertTrue(notes.lacking_entry(bad), bad)

    def test_jargon_allowed_in_record(self):
        self.assertEqual(notes.lacking_entry(ENTRY + "\n渲染、基準、PR\n"), [])

    def test_readme_is_not_an_entry(self):
        self.assertNotIn("README.md", notes.pending())


class PullRequest(unittest.TestCase):
    def test_normal(self):
        go = lambda *files: notes.check_pr(files, "v10.38", "v10.38", ["a.md"])
        self.assertTrue(go("ppt4g/diagrams.js"))
        self.assertTrue(go("ppt4g/diagrams.js", "changes/README.md"))
        self.assertEqual(go("ppt4g/diagrams.js", "changes/魚骨圖.md"), [])
        self.assertEqual(go("CLAUDE.md"), [])

    def test_release(self):
        self.assertIn("a.md", notes.check_pr(["ppt4g/x"], "v10.38", "v10.39", ["a.md"])[0])
        self.assertEqual(notes.check_pr(["ppt4g/x", "changes/a.md"], "v10.38", "v10.39", []), [])


class Page(unittest.TestCase):
    def test_record(self):
        log = "# 紀錄\n\n## v10.38（日期）\n\n新的\n\n## v10.37（日期）\n\n舊的\n"
        self.assertEqual([notes.record(log, v) for v in ("v10.38", "v10.37", "v1.0")], ["新的", "舊的", ""])

    def test_page(self):
        made = notes.page(GOOD, "技術紀錄", "a/b", "v10.38", "v10.37", ["二 (#2)", "沒有編號", "一 (#1)"])
        self.assertLess(made.index("## 我需要做什麼？"), made.index("<details>"))
        self.assertLess(made.index("<details>"), made.index("技術紀錄"))
        self.assertLess(made.index("pull/1"), made.index("pull/2"))
        self.assertIn("compare/v10.37...v10.38", made)


class Publish(unittest.TestCase):
    def go(self, there, made):
        calls = []

        def gh(*command):
            calls.append(command)
            return json.dumps(there)
        notes.publish(made, "v10.38", "a/b", "x.zip", gh)
        return [c[2:4] for c in calls[1:]]

    def test_new_same_changed(self):
        made = {"v10.38": ("題", "文\n")}
        old = {"tag_name": "v10.38", "name": "題", "body": "文"}
        self.assertEqual(self.go([], made), [("create", "v10.38")])
        self.assertEqual(self.go([old], made), [])
        self.assertEqual(self.go([dict(old, body="舊文")], made), [("edit", "v10.38")])

    def test_old_versions_untouched(self):
        self.assertEqual(self.go([{"tag_name": "v10.37", "name": "v10.37", "body": "見 CHANGELOG.md"}, {"tag_name": "v10.38", "name": "題", "body": "文"}], {"v10.38": ("題", "文")}), [])


if __name__ == "__main__":
    unittest.main()
