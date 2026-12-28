#!/usr/bin/env python3
"""交付關卡：審稿驗收（視覺檢查＋脫稿可讀，每一頁都要有獨立審稿者的紀錄）通過，才把 pptx 與 HTML 預覽放進 deliver/；沒通過就印出必修項、不產生任何檔案。
沒有任何豁免：沒有獨立審稿者（子代理或人工）可用時，改用 readability_review.py prepare --pack 把待審包交給使用者，簡報在驗收通過前不能交付。
用法：python3 scripts/deliver.py deck.pptx [--spec=規格檔] [--review=DIR] [--out=DIR] [--no-html]
--spec    建出這份簡報的規格檔（v10.25）：列出與規劃快照（meta.planSnapshot）的差異表；內容頁數與簡報對不上就不交付。沒給＝不比對，摘要會註明
--review  驗收紀錄資料夾（預設 <簡報名>_review，與 readability_review.py 同一個）
--out     交付資料夾（預設簡報所在資料夾下的 deliver/）
--no-html 不產生 HTML 預覽
通過時，交付資料夾裡那一份 pptx 的檔案屬性（內容狀態）會從「未驗收」改成「已驗收」，並再跑一次 schema 驗證；建置出來的檔案永遠是「未驗收」，所以沒經過這道關卡的檔案一眼就看得出來。
通過時會印出「審稿紀錄摘要」（逐頁的審稿結論、規劃結論、對照結果、fix；有 fix 的頁標「需抽查」排在前面），同樣內容寫進 deliver_report.json，方便人工抽查紀錄是否屬實。
未通過時，交付資料夾裡同名的舊檔（pptx、預覽、deliver_report.json）會一併移除，避免交付到與現在這份簡報不一致的舊版本。
只交付 deliver/ 裡的檔案。結束碼：未通過 3；其他錯誤 2；通過 0。"""
import argparse, json, os, re, shutil, subprocess, sys, time

here = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('deck'); ap.add_argument('--spec'); ap.add_argument('--review'); ap.add_argument('--out'); ap.add_argument('--no-html', action='store_true')
a = ap.parse_args()
deck = os.path.abspath(a.deck)
if not os.path.exists(deck): print(f'找不到簡報：{deck}', file=sys.stderr); sys.exit(2)
review = os.path.abspath(a.review or os.path.splitext(deck)[0] + '_review')
out = os.path.abspath(a.out or os.path.join(os.path.dirname(deck), 'deliver'))
name = os.path.splitext(os.path.basename(deck))[0]
targets = [os.path.join(out, os.path.basename(deck)), os.path.join(out, name + '-preview.html'), os.path.join(out, 'deliver_report.json')]



def fail_cleanup(msg):
    removed = [t for t in targets if os.path.exists(t)]
    for t in removed: os.remove(t)
    if removed: print('已移除交付資料夾裡的舊檔，避免交付過期版本：' + '、'.join(os.path.basename(t) for t in removed))
    print(msg); sys.exit(3)


r = subprocess.run([sys.executable, os.path.join(here, 'readability_review.py'), 'verify', deck, f'--out={review}'], capture_output=True, text=True)
if r.stdout.strip(): print(r.stdout.strip())
if r.returncode != 0:
    if r.stderr.strip(): print(r.stderr.strip(), file=sys.stderr)
    fail_cleanup('交付關卡未通過：沒有產生任何交付檔。沒有任何豁免；補完審稿驗收後再跑一次。沒有獨立審稿者可用時，用 readability_review.py prepare --pack 把待審包交給使用者。')
m = re.search(r'通過（內容頁 (\d+) 頁＋只查視覺 (\d+) 頁', r.stdout)
status = f'審稿驗收：通過（內容頁 {m.group(1)} 頁＋只查視覺 {m.group(2)} 頁）' if m else '審稿驗收：不適用（沒有頁面）'
kind, readability, summary = 'ok', {'status': 'passed', 'summary': r.stdout.strip().splitlines()[-1]}, []
try:
    res = json.load(open(os.path.join(review, 'readability_result.json'), encoding='utf-8'))
    readability.update({'audience': res.get('audience'), 'reviewers': res.get('reviewers')})
    readability['reviewer_kinds'] = {rv: sorted({e['reviews'][rv]['kind'] for e in res['pages'].values() if rv in e['reviews']}) for rv in res.get('reviewers', [])}
    readability['pages'] = summary = []
    for p, e in sorted((res.get('pages') or {}).items(), key=lambda kv: int(kv[0])):
        revs = {k: {'kind': v.get('kind', ''), 'understood': v.get('understood', ''), 'conclusion': v.get('conclusion', ''), 'unclear_terms': v.get('unclear_terms') or [],
                    'issues': len(v.get('issues') or [])} for k, v in (e.get('reviews') or {}).items()}
        summary.append({'page': int(p), 'kind': e.get('kind', 'content'), 'check': bool(str(e.get('fix', '')).strip() or str(e.get('kept', '')).strip() or str(e.get('user_ok', '')).strip()), 'user_ok': e.get('user_ok', ''), 'round': e.get('round', 1), 'kept': e.get('kept', ''), 'opinions': [str(i.get('desc', '')) for v in (e.get('reviews') or {}).values() for i in (v.get('issues') or []) if isinstance(i, dict)] + ['、'.join(map(str, v['missing'])) if isinstance(v['missing'], list) else str(v['missing']) for v in (e.get('reviews') or {}).values() if v.get('missing')], 'reviews': revs, 'planned': e.get('planned', ''), 'verdict': e.get('verdict', ''), 'fix': e.get('fix', '')})
except Exception: summary = []
try:   # v9.33：整份層級審稿摘要
    dk = res.get('deck') or {}
    try:   # v10.27（B-3）：第 2 輪起新提出、只算建議的意見，交付摘要列出（不擋）
        sys.path.insert(0, here); from readability_review import deck_triage
        _notes = deck_triage(dk)['notes'] if dk else []
    except Exception: _notes = []
    readability['deck'] = {'notes': _notes, 'round': dk.get('round', 0), 'key': dk.get('key', ''), 'questions': dk.get('questions', []), 'verdict': dk.get('verdict', ''), 'fix': dk.get('fix', ''),
                           'bridges': len(dk.get('bridges') or []), 'user_ok': dk.get('user_ok', ''), 'decision': dk.get('decision', ''), 'decision_history': dk.get('decision_history', []),
                           'auto_fix': dk.get('auto_fix'), 'auto_history': dk.get('auto_history') or [],
                           'reviews': {k: {'kind': v.get('kind', ''), 'story_ok': v.get('story_ok', ''), 'storyline': v.get('storyline', ''), 'key_message': v.get('key_message', ''),
                                           'jumps': len(v.get('jumps') or []), 'bridged': {a_: sum(1 for b in (v.get('bridges') or []) if b.get('answered') == a_) for a_ in ('有', '部分', '沒有')}, 'answered': {a_: sum(1 for q in (v.get('questions') or []) if q.get('answered') == a_) for a_ in ('有', '部分', '沒有')}}
                                       for k, v in (dk.get('reviews') or {}).items()}}
except Exception: pass

# v10.25（B）：與規劃快照的差異（只列出、不擋）；規格檔與簡報的內容頁數對不上就不交付（比錯檔案的差異表沒有意義）
plan = {'status': 'not_compared'}
if a.spec:
    if not os.path.exists(a.spec): print(f'找不到規格檔：{a.spec}', file=sys.stderr); sys.exit(2)
    pr = subprocess.run(['node', os.path.join(here, '..', 'make.js'), a.spec, '--plan-diff'], capture_output=True, text=True)
    try: pd = json.loads(pr.stdout.strip().splitlines()[-1])
    except Exception: print('無法比對規劃快照：' + ((pr.stderr or pr.stdout).strip().splitlines() or ['未知原因'])[-1], file=sys.stderr); sys.exit(2)
    ncontent = sum(1 for s_ in summary if s_.get('kind') == 'content') if summary else None
    if ncontent is not None and pd.get('contentPages') != ncontent:
        fail_cleanup(f'交付關卡未通過：--spec 的規格檔有 {pd.get("contentPages")} 個內容頁，簡報有 {ncontent} 個，對不上；請給建出這份簡報的那份規格檔。沒有產生任何交付檔。')
    plan = {'status': 'missing' if pd.get('missing') else 'compared', 'frozenAt': pd.get('frozenAt', ''), 'diff': pd.get('lines', [])}
# v10.25（D）：原文比對摘要
source = {'status': 'not_done'}
try:
    sd = res.get('source')
    if isinstance(sd, dict):
        rv = (sd.get('reviews') or {}).get('A') or {}
        source = {'status': 'done', 'paths': [os.path.basename(x) for x in sd.get('paths', [])], 'kind': rv.get('kind', ''), 'issues': rv.get('issues') or [], 'core': rv.get('core') or [], 'fix': sd.get('fix', ''), 'user_ok': sd.get('user_ok', '')}
except Exception: pass

os.makedirs(out, exist_ok=True)
dst = targets[0]; shutil.copy2(deck, dst); files = [dst]
sys.path.insert(0, here)
import fix_pptx
fix_pptx.set_status(dst, '已驗收')   # 只改檔案屬性；建置出來的檔案是「未驗收」
if fix_pptx.get_status(dst) != '已驗收': fail_cleanup('交付關卡未通過：無法在交付檔寫入「已驗收」標記，沒有產生任何交付檔。')
sc = subprocess.run([sys.executable, os.path.join(here, 'schema_check.py'), dst], capture_output=True, text=True)
if sc.returncode == 3:   # 4＝缺 lxml 或 schema，無法執行；與 gate.py 一樣只提醒
    print(sc.stdout.strip()); fail_cleanup('交付關卡未通過：交付檔的 schema 驗證失敗，沒有產生任何交付檔。')
if sc.returncode == 4: print('⚠ 交付檔的 schema 驗證未能執行（' + ((sc.stderr or '').strip().splitlines() or ['未知原因'])[-1] + '）')
if not a.no_html:
    r = subprocess.run([sys.executable, os.path.join(here, 'preview_html.py'), dst, f'--out={targets[1]}', f'--status={status}', f'--status-kind={kind}'], capture_output=True, text=True)
    if r.returncode == 0 and os.path.exists(targets[1]): files.append(targets[1])
    else: print('⚠ HTML 預覽沒產生（' + ((r.stderr or r.stdout).strip().splitlines() or ['未知原因'])[-1] + '）；pptx 已放進交付資料夾')
json.dump({'deck': os.path.basename(deck), 'delivered_at': time.strftime('%Y-%m-%d %H:%M:%S'), 'file_status': '已驗收', 'readability': readability, 'plan_diff': plan, 'source_check': source, 'files': [os.path.basename(f) for f in files]},
          open(targets[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('可交付（只交付這個資料夾裡的檔案）：')
for f in files: print('  ' + f)
if plan['status'] == 'compared':
    print(f"\n與已確認規劃的差異（快照 {plan['frozenAt'] or '日期未記'}；只列出、不擋；不比對標題）：" + ('沒有差異' if not plan['diff'] else ''))
    for x in plan['diff']: print('  - ' + x)
elif plan['status'] == 'missing': print('\n⚠ 規格檔沒有規劃快照（meta.planSnapshot），沒有比對與已確認規劃的差異')
else: print('\n⚠ 沒有給 --spec，沒有比對與已確認規劃的差異（規格檔路線請加 --spec=規格檔）')
if source['status'] == 'done':
    iss = source['issues']; by = {t: sum(1 for x in iss if x.get('type') == t) for t in ('歸屬', '確定度', '不符')}
    nocore = [c for c in source['core'] if not c.get('where')]
    print(f"\n原文比對（原文：{'、'.join(source['paths'])}；審稿者 A：{source['kind']}）：問題 {len(iss)} 項（歸屬 {by['歸屬']}、確定度 {by['確定度']}、不符 {by['不符']}）｜核心主張 {len(source['core'])} 項，畫面上沒有 {len(nocore)} 項" + ('【需抽查】' if (iss or nocore) else ''))
    for x in iss[:12]: print(f"  - 第 {x.get('page')} 頁{x.get('where', '')}｜{x.get('type')}｜{str(x.get('text', ''))[:30]}｜原文：{str(x.get('source', ''))[:30]}")
    for c in nocore: print(f"  - 核心主張沒出現在畫面上：{str(c.get('claim', ''))[:40]}")
    if source['fix']: print(f"    fix：{source['fix'][:80]}")
    if source['user_ok']: print(f"    使用者同意保留：{source['user_ok'][:80]}")
else: print('\n原文比對：未做（素材有原文時，規格檔要寫 meta.source，prepare 帶 --spec 就會產生原文比對指令）')
dkr = readability.get('deck')
if dkr and dkr.get('reviews'):
    cutd = lambda s, n=48: (lambda x: x if len(x) <= n else x[:n] + '…')(re.sub(r'\s+', ' ', str(s or '')).strip())
    print('\n整份層級審稿（標題串讀、過場、核心訊息、預期的問與答；腳本只能確認紀錄有填）' + ('【需抽查】' if (dkr['fix'] or dkr.get('user_ok') or dkr.get('auto_history')) else ''))
    for k, v in dkr['reviews'].items():
        a_ = v['answered']
        b_ = v.get('bridged') or {}
        print(f"  審稿者 {k}（{v['kind']}）：串讀 {v['story_ok']}｜跳躍 {v['jumps']} 處｜過場接住 有 {b_.get('有', 0)}／部分 {b_.get('部分', 0)}／沒有 {b_.get('沒有', 0)}（共 {dkr.get('bridges', 0)} 句）｜問與答 有 {a_['有']}／部分 {a_['部分']}／沒有 {a_['沒有']}｜讀出的核心訊息：{cutd(v['key_message'])}")
    print(f"  規劃的核心訊息：{cutd(dkr['key']) or '（未提供）'}｜對照：{dkr['verdict'] or '—'}" + ('' if dkr['questions'] else '｜未提供預期的問與答清單'))
    if dkr['fix']: print(f"    fix：{cutd(dkr['fix'], 80)}")
    for x in (dkr.get('decision_history') or []) + ([dkr['decision']] if dkr.get('decision') else []): print(f"    使用者對整份層級未決問題的決定（修）：{cutd(x, 80)}")
    if (dkr.get('auto_fix') or {}).get('text'): print(f"    使用者授權之後同類的問題照建議修：{cutd(dkr['auto_fix']['text'], 80)}")
    for h in dkr.get('auto_history') or []:   # 議題 #35：依授權修正、沒有逐題問過的，全部列出
        print(f"    第 {h.get('round', '?')} 輪依授權直接修正（沒有逐題問過，請告訴使用者）：{len(h.get('items') or [])} 項")
        for x in h.get('items') or []: print(f"      - 問題：{cutd(x, 90)}")
        for e in h.get('edits') or []: print(f"      - 第 {e.get('page')} 頁標題或重點句：{cutd('｜'.join(map(str, e.get('before') or [])) or '（沒有這頁）', 60)} → {cutd('｜'.join(map(str, e.get('after') or [])) or '（刪掉這頁）', 60)}")
        if not h.get('edits'): print('      - 標題與重點句沒有改；改了哪些內文請另外說明')
    if dkr.get('user_ok'): print(f"    使用者同意保留（跳躍／串讀部分／過場沒接住）：{cutd(dkr['user_ok'], 80)}")
    if dkr.get('notes'):
        print(f"  第 {dkr.get('round', '?')} 輪新提出、只算建議的意見（落在上一輪之後沒改過的頁，沒有擋）：{len(dkr['notes'])} 項")
        for x in dkr['notes'][:6]: print(f"    - {cutd(x, 70)}")
if summary:
    cut = lambda s, n=48: (lambda x: x if len(x) <= n else x[:n] + '…')(re.sub(r'\s+', ' ', str(s or '')).strip())
    ks = '；'.join(f'審稿者 {k}：{"／".join(v)}' for k, v in readability.get('reviewer_kinds', {}).items())
    print('\n請抽看：第一個內容頁與各章第一頁。審稿者是 LLM，懂的比一般觀眾多，審稿判「能懂」只代表他讀得通，不代表人看得懂。')
    print(f'審稿者類型（自己申報，腳本無法確認是否真的獨立）：{ks}')
    kept = [s for s in summary if s.get('kept')]
    if kept:   # v10.36：主代理沒照審稿者改的地方，一定要讓使用者看到
        print('\n查證後保留原內容（審稿者有意見、但沒有照改；請你判斷，交付時要逐項告訴使用者）：')
        for s in kept: print(f"  第 {s['page']} 頁｜審稿者：{cut('；'.join(s['opinions']), 80)}\n    保留的證據：{re.sub(chr(10), ' ', s['kept'])}")
    half = [s for s in summary if s.get('user_ok')]
    if half:   # 議題 #14
        print('\n仍是「部分懂」、由使用者同意保留的頁：')
        for s in half: print(f"  第 {s['page']} 頁（審了 {s['round']} 輪）｜使用者：{cut(s['user_ok'], 80)}")
    print('審稿紀錄摘要（腳本只能確認紀錄有填，不能確認屬實；有 fix 或保留的頁最可能被敷衍，請優先抽查畫面與紀錄是否對得上）：')
    for s in sorted(summary, key=lambda s: (not s['check'], s['page'])):
        if s['kind'] != 'content':
            print(f"  第 {s['page']} 頁（非內容頁，只查視覺）" + ('【需抽查】' if s['check'] else '') + '｜' + '、'.join(f"審稿者 {k}：{v['issues']} 項視覺問題" for k, v in s['reviews'].items()))
            if s['fix']: print(f"    fix：{cut(s['fix'], 80)}")
            continue
        print(f"  第 {s['page']} 頁" + ('【需抽查】' if s['check'] else '') + f"｜對照：{s['verdict']}｜規劃：{cut(s['planned'])}")
        for k, v in s['reviews'].items():
            print(f"    審稿者 {k}：{v['understood']}｜{cut(v['conclusion'])}" + (f"｜看不懂的詞：{'、'.join(v['unclear_terms'])}" if v['unclear_terms'] else ''))
        if s['fix']: print(f"    fix：{cut(s['fix'], 80)}")
