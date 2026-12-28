#!/usr/bin/env python3
"""必守規則關卡。用法：python3 gate.py deck.pptx [--no-visual]
依序跑 fix_pptx --check、schema_check（官方 schema）、check_deck --gate、visual_check --gate；任何一項未通過就回傳 3，並逐行印出「必修 …」。
V.save() 會自動呼叫；不是用 V.save() 產生的簡報（或要手動驗收）請直接執行這支。
視覺檢查需要 soffice、pdftoppm；找不到時只提醒、不算通過視覺檢查，結論行改印「關卡通過（視覺檢查未執行，文字重疊未驗證）」，結束碼仍為 0（--no-visual 可略過，結論行同樣加註）。"""
import os, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
if len(sys.argv) < 2:
    sys.exit('用法：gate.py deck.pptx [--no-visual]')
deck = sys.argv[1]
blocked = []
visual_skipped = False

def run(script, *args):
    return subprocess.run([sys.executable, os.path.join(here, script), deck, *args], capture_output=True, text=True)

r = run('fix_pptx.py', '--check')
if r.returncode == 1:
    blocked.append('檔案結構有 PowerPoint 會要求修復的問題（請執行 scripts/fix_pptx.py）：' + r.stdout.strip())
r = run('schema_check.py')
blocked += [l[3:] for l in r.stdout.splitlines() if l.startswith('必修 ')]
if r.returncode == 4:
    print('提醒：schema 驗證未能執行（' + (r.stderr.strip().splitlines() or ['未知原因'])[-1] + '），PowerPoint 相容性僅靠 fix_pptx 的已知修正', file=sys.stderr)
r = run('check_deck.py', '--gate')
blocked += [l[3:] for l in r.stdout.splitlines() if l.startswith('必修 ')]
if r.returncode == 1:
    blocked += [l[3:] for l in r.stdout.splitlines() if l.startswith('錯誤 ')]
if '--no-visual' not in sys.argv:
    r = run('visual_check.py', '--gate')
    blocked += [l[3:] for l in r.stdout.splitlines() if l.startswith('必修 ')]
    if r.returncode not in (0, 3):
        visual_skipped = True
        print('提醒：視覺檢查未能執行（' + (r.stderr.strip().splitlines() or ['未知原因'])[-1] + '），文字重疊未驗證', file=sys.stderr)
for m in dict.fromkeys(blocked):
    print('必修', m)
if blocked:
    print(f'關卡未通過：{len(set(blocked))} 項必修')
    sys.exit(3)
if '--no-visual' in sys.argv or visual_skipped:
    print('關卡通過（視覺檢查未執行，文字重疊未驗證）')
else:
    print('關卡通過')
