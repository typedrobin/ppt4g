"""發行公告：檢查 RELEASE_NOTES.md 看不看得懂，並放到 GitHub 的發布頁。

  python3 release/notes.py check          檢查公告有沒有寫齊（開 PR 時自動執行）
  python3 release/notes.py next           印出還沒發布的修改（changes/ 裡的小檔案）
  python3 release/notes.py pr origin/main  檢查這個 PR 有沒有附小檔案（開 PR 時自動執行）
  python3 release/notes.py show v11       印出發布頁會看到的樣子
  python3 release/notes.py publish 檔案    發布新版，並讓發布頁和公告一致（合併之後自動執行）

程式只擋得住缺漏和已知的行話。好不好懂，還是要照 CLAUDE.md 找人試讀。
只用 Python 內建套件。
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEAD = re.compile(r"^## (v\d+(?:\.\d+)?)(?:：(.+?)（(\d{4}-\d{2}-\d{2})）)?[ \t]*$", re.M)
LOG = re.compile(r"^## (v[\d.]+).*$", re.M)
MAIN = "ppt4g/maintaining/maintaining.md"  # 「目前版本」寫在這裡
WHAT, DO = "### 這一版有什麼不同", "### 我需要做什麼？"
WHO = ("第一次用", "已經在用", "以前做過")
NEWS, TECH, NONE = "## 公告", "## 技術紀錄", "不放公告"  # changes/ 小檔案的段落
SHORT = 40  # 一項改變不到這麼多字，多半只說了改什麼，沒說對使用的人有什麼差別
# 只有維護 ppt4g 的人才懂的詞，公告裡要換成白話。看到新的行話就加進來。
JARGON = ("PR", "CI", "Actions", "token", "JSON", "CHANGELOG", "SKILL.md", "smoke.sh", "diagrams.js", "make.js", "fishbone",
          "規格檔", "基準", "關卡", "必修", "渲染", "建置", "審稿", "子代理", "備援", "欄位", "接點", "主幹", "議題", "合併", "分支", "色盤")


def split(text):
    """[(版本, 標題, 內容)]，新的在前面。"""
    found = list(HEAD.finditer(text))
    return [(m[1], m[2], text[m.end():n.start() if n else len(text)].strip()) for m, n in zip(found, found[1:] + [None])]


def jargon(text):
    """用到了哪些行話；網址和 `程式碼` 不算。"""
    plain = re.sub(r"https?://\S+|`[^`]*`", "", text)
    has = lambda w: re.search(rf"(?<![A-Za-z]){re.escape(w)}(?![A-Za-z])", plain) if w.isascii() else w in plain
    return [f"「{w}」是行話，要換成白話" for w in JARGON if has(w)]


def lacking(title, body):
    """這一版的公告還缺什麼；不缺就是空的。"""
    out = [] if title else ["標題要寫成「## v11：一句話說最重要的改變（2026-12-28）」"]
    if WHAT not in body or DO not in body or body.index(WHAT) > body.index(DO):
        return out + [f"要依序有「{WHAT}」和「{DO}」"]
    start, rest = body.split(WHAT, 1)
    what, todo = rest.split(DO, 1)
    if len(start.strip()) < SHORT:
        out.append("開頭要先用幾句話說 ppt4g 是什麼、這一版主要改了什麼")
    items = re.split(r"^\*\*(\d+\. .+?)\*\*[ \t]*$", what, flags=re.M)[1:]
    if not items:
        out.append("每一項改變要有自己的小標題，寫成「**1. 改變是什麼**」")
    out += [f"「{name}」太短，要說以前怎樣、現在怎樣、對使用的人有什麼差別" for name, said in zip(items[::2], items[1::2]) if len(said.strip()) < SHORT]
    out += [f"「我需要做什麼？」要說「{who}」的人該怎麼做" for who in WHO if f"**{who}" not in todo]
    return out + jargon(f"{title or ''}\n{body}")


def check(text, version):
    """整份公告的問題。最上面那一版要是現在的版本。"""
    parts = split(text)
    if not parts or parts[0][0] != version:
        return [f"RELEASE_NOTES.md 最上面要是 {version}，現在是 {parts[0][0] if parts else '空的'}"]
    return [f"{name}：{problem}" for name, title, body in parts for problem in lacking(title, body)]


def pending(root=ROOT):
    """{檔名: 內容}：還沒發布的修改。"""
    return {p.name: p.read_text(encoding="utf-8") for p in sorted((root / "changes").glob("*.md")) if p.name != "README.md"}


def sections(text):
    """小檔案的（公告, 技術紀錄）；段落不齊就是 None。"""
    m = re.fullmatch(rf"\s*{NEWS}[ \t]*\n(.*?)^{TECH}[ \t]*\n(.*)", text, re.M | re.S)
    return (m[1].strip(), m[2].strip()) if m else None


def lacking_entry(text):
    """changes/ 的一個小檔案還缺什麼；不缺就是空的。"""
    parts = sections(text)
    if not parts:
        return [f"要依序有「{NEWS}」和「{TECH}」，寫法見 changes/README.md"]
    news, tech = parts
    out = [] if len(tech) >= SHORT else ["技術紀錄太短，要說改了什麼、怎麼驗證、已知限制"]
    if news == NONE:
        return out
    if len(news) < SHORT or "以前" not in news or "現在" not in news:
        out.append(f"公告要說以前怎樣、現在怎樣、對使用的人有什麼差別；使用者感覺不到的修改，只寫「{NONE}」")
    return out + jargon(news)


def check_pr(changed, before, now, left):
    """這個 PR 的問題。changed 是改到的檔案，before／now 是改之前和現在的版本，left 是還留著的小檔案。"""
    if before != now:
        return [f"這是發布 PR（{before} → {now}），changes/ 的小檔案整理進公告後要刪掉：{'、'.join(left)}"] if left else []
    mine = [f for f in changed if f.startswith("changes/") and f.endswith(".md") and f != "changes/README.md"]
    if any(f.startswith("ppt4g/") for f in changed) and not mine:
        return ["改了 ppt4g/，要在 changes/ 加一個小檔案說明，寫法見 changes/README.md"]
    return []


def record(log, version):
    """CHANGELOG.md 裡這一版的技術紀錄；沒有就是空字串。"""
    found = list(LOG.finditer(log))
    return next((log[m.end():n.start() if n else len(log)].strip() for m, n in zip(found, found[1:] + [None]) if m[1] == version), "")


def page(body, tech, repo, version, before, commits):
    """發布頁的內容：公告，下面收合技術紀錄、PR 和完整差異。commits 是 commit 的標題，新的在前面。"""
    prs = [(m[1], m[2]) for m in (re.match(r"(.+) \(#(\d+)\)$", line) for line in commits) if m]
    more = [tech] if tech else []
    if prs:
        more.append("\n".join(f"- {name}（[#{n}](https://github.com/{repo}/pull/{n})）" for name, n in reversed(prs)))
    if before:
        more.append(f"[和 {before} 之間的完整差異](https://github.com/{repo}/compare/{before}...{version})")
    out = [body.replace("\n### ", "\n## ")]
    if more:
        out += ["---", "<details>\n<summary>給想看技術細節的人</summary>", *more, "</details>"]
    return "\n\n".join(out) + "\n"


def run(*command):
    return subprocess.run(command, cwd=ROOT, check=True, stdout=subprocess.PIPE, encoding="utf-8").stdout


def pages(text, log, repo):
    """{版本: (標題, 內容)}。還沒有標籤的，就看到現在為止。"""
    tags, order, out = set(run("git", "tag").split()), [m[1] for m in LOG.finditer(log)], {}
    for version, title, body in split(text):
        older = order[order.index(version) + 1:] if version in order else []
        before = next((v for v in older if v in tags), None)
        commits = run("git", "log", "--format=%s", f"{before}..{version if version in tags else 'HEAD'}").splitlines() if before else []
        out[version] = (f"{version}：{title}" if title else version, page(body, record(log, version), repo, version, before, commits))
    return out


def publish(made, version, repo, file, gh=run):
    """新的版本就發布；已經發布過的，只有標題或內容不同時才更新。下載檔不會動，沒有公告的舊版也不動。"""
    there = {r["tag_name"]: r for r in json.loads(gh("gh", "api", f"repos/{repo}/releases?per_page=100"))}
    for name, (title, body) in made.items():
        old = there.get(name)
        if not old and name != version or old and (old["name"], (old["body"] or "").replace("\r\n", "\n").strip()) == (title, body.strip()):
            continue
        with tempfile.TemporaryDirectory() as folder:
            notes = Path(folder) / "notes.md"
            notes.write_text(body, encoding="utf-8")
            if old:
                gh("gh", "release", "edit", name, "--title", title, "--notes-file", str(notes))
            else:
                gh("gh", "release", "create", name, file, "--target", run("git", "rev-parse", "HEAD").strip(), "--title", title, "--notes-file", str(notes))
        print(f"{'更新公告' if old else '發布'}：{title}")


def main(argv):
    read = lambda name: (ROOT / name).read_text(encoding="utf-8")
    text, log = read("RELEASE_NOTES.md"), read("CHANGELOG.md")
    current = lambda t: re.search(r"^目前版本：(v[\d.]+)", t, re.M)[1]
    version, waiting = current(read(MAIN)), pending()
    repo = os.environ.get("GITHUB_REPOSITORY", "typedrobin/ppt4g")
    if argv == ["check"]:
        problems = check(text, version) + [f"changes/{name}：{p}" for name, entry in waiting.items() for p in lacking_entry(entry)]
        sys.exit("發行公告還不能用：\n" + "\n".join(f"- {p}" for p in problems) if problems else print("發行公告寫齊了"))
    if argv == ["next"]:
        print(f"目前版本 {version}，還沒發布的修改有 {len(waiting)} 個")
        for name, entry in waiting.items():
            print(f"\n【{name[:-3]}】\n{(sections(entry) or ('格式不對，請執行 check',))[0]}")
    elif len(argv) == 2 and argv[0] == "pr":
        base = run("git", "merge-base", argv[1], "HEAD").strip()
        changed = run("git", "diff", "-z", "--no-renames", "--name-only", base, "HEAD").split("\0")
        problems = check_pr(changed, current(run("git", "show", f"{base}:{MAIN}")), version, list(waiting))
        sys.exit("\n".join(problems) if problems else print("這個 PR 的說明齊了"))
    elif len(argv) == 2 and argv[0] == "show" and argv[1] in (made := pages(text, log, repo)):
        print("# {}\n\n{}".format(*made[argv[1]]))
    elif len(argv) == 2 and argv[0] == "publish":
        publish(pages(text, log, repo), version, repo, argv[1])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
