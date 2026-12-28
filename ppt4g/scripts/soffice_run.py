#!/usr/bin/env python3
"""soffice_run.py —— 統一的 LibreOffice 轉 PDF 呼叫，供 visual_check.py、preview_html.py、review_copy.py、theme_preview.py、preview.sh、maintaining/render_compare.py 共用。
命令列：python3 scripts/soffice_run.py deck.pptx [輸出資料夾]   成功印出 PDF 路徑；失敗印一行原因、結束碼 1（輸出資料夾預設為檔案所在資料夾）
程式內：from soffice_run import to_pdf, SofficeError；pdf = to_pdf(src, outdir)，失敗丟 SofficeError（訊息可直接給使用者看）
做法：每次轉檔用獨立的暫存設定資料夾（避免被其他正在跑的 soffice 佔住），失敗再試一次；缺 soffice、逾時、轉檔失敗各有一行清楚訊息，不丟堆疊。
備援：沙盒擋掉 AF_UNIX socket 時，裸 soffice 可能卡住；此時若內建 pptx 技能的 soffice.py 存在就改用它（它會自己處理）。其餘情況不依賴那個路徑。實測（擋掉連線後真的轉檔）：裸 soffice 立刻失敗，改用 soffice.py 約 2 秒轉好；兩者都不行時會說明是連線限制。"""
import os, shutil, socket, subprocess, sys, tempfile
from pathlib import Path

BUILTIN = '/mnt/skills/public/pptx/scripts/office/soffice.py'


class SofficeError(Exception):
    pass


def find_soffice():
    return shutil.which('soffice') or shutil.which('libreoffice')


def _unix_socket_ok():
    try:
        socket.socket(socket.AF_UNIX, socket.SOCK_STREAM).close()
        return True
    except OSError:
        return False


def to_pdf(src, outdir, timeout=300, tries=2):
    """把 src（pptx 等）轉成 outdir 裡的同名 PDF，回傳 PDF 路徑。"""
    exe = find_soffice()
    if not exe:
        raise SofficeError('找不到 soffice（LibreOffice）：請安裝，並確認它在 PATH 裡')
    src = os.path.abspath(src)
    if not os.path.isfile(src):
        raise SofficeError(f'找不到要轉檔的檔案：{src}')
    os.makedirs(outdir, exist_ok=True)
    pdf = os.path.join(outdir, os.path.splitext(os.path.basename(src))[0] + '.pdf')
    if os.path.exists(pdf):
        os.remove(pdf)   # 避免把舊檔當成這次的結果
    use_builtin = os.path.exists(BUILTIN) and not _unix_socket_ok()
    reason = ''
    for _ in range(tries):
        prof = None
        try:
            if use_builtin:
                cmd = [sys.executable, BUILTIN, '--headless', '--convert-to', 'pdf', '--outdir', outdir, src]
            else:
                prof = tempfile.mkdtemp(prefix='lo_profile_')
                cmd = [exe, f'-env:UserInstallation={Path(prof).as_uri()}', '--headless', '--convert-to', 'pdf', '--outdir', outdir, src]
            try:
                r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
            except subprocess.TimeoutExpired:
                reason = f'轉檔超過 {timeout} 秒沒有結束'
                continue
            except OSError as e:
                raise SofficeError(f'無法執行 soffice：{e.strerror or e}')
            if os.path.exists(pdf):
                return pdf
            lines = ((r.stderr or '') + (r.stdout or '')).strip().splitlines()
            reason = '系統不允許 LibreOffice 需要的本機連線（socket），請換一個沒有這個限制的環境' if not use_builtin and not _unix_socket_ok() else lines[-1][:150] if lines else ''
        finally:
            if prof:
                shutil.rmtree(prof, ignore_errors=True)
    raise SofficeError('轉 PDF 失敗（找得到 soffice，但沒有產生 PDF）：' + (reason or 'soffice 沒有輸出任何訊息；可再試一次，並確認沒有其他 soffice 正在執行'))


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('用法：soffice_run.py deck.pptx [輸出資料夾]')
    try:
        print(to_pdf(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.abspath(sys.argv[1]))))
    except SofficeError as e:
        sys.exit(str(e))
