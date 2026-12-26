"""Package Seyir with its own Chromium for the TV. Nothing in the vendor archive is run on the host."""
from pathlib import Path
from hashlib import sha256
import gzip
import io
import json
import subprocess
import tarfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / 'dist/seyir-chromium'
SOURCE = OUT / 'vendor/chromium.ipk'
VENDOR = 'io.github.sarahahzub.chromium'
RELEASE = '1.1.38'
SHA = '4bb9dd9088d05ed9eee22ebe51a2ee01b7ff4df1b3b48692026b484403031b29'
APP = 'io.github.cmrnrbs.seyir'
EPOCH = 1760000000


NOTICE = f"""The engine in browser/, bin/run and lib/ is WebOS-Chromium v{RELEASE}, as released by its authors at
https://github.com/sarahahzub/WebOS-Chromium (sources, build steps and notices: folder source/ there).

Seyir changes two bytes of browser/chrome, so that OK opens the TV's keyboard again after Back has closed it, and has
its own start script, bin/run.sh, made from theirs. How: chromium/package.py in Seyir's sources,
https://github.com/cmrnrbs/seyir. Seyir is not made or endorsed by the authors of WebOS-Chromium or Chromium.
"""


# Chromium keeps its own lists of the pages that were open. Seyir's history is the one that the viewer sees, clears and
# switches off, so the others do not outlive a start. Sites' cookies, their storage and Seyir's own are other files.
FORGET = r'''(cd "$S/profile/Default" && rm -rf History* "Visited Links" Favicons* "Top Sites"* Shortcuts* "Network Action Predictor"* Sessions* ../segmentation_platform)
'''


# The language of the TV's menus, for "Automatic" in Seyir and for the sites. The engine only comes with English menus of
# its own, and says "en-US" to everyone unless it is told. LG's settings service is asked the way upstream asks it for
# the country: in the background, one key in a call, the answer kept for the next start.
ASK_LANGUAGE = r'''SEYIR_LQ=$T/language.reply
rm -f "$SEYIR_LQ"
seyir_ui_of() { sed -n 's/.*"UI" *: *"\([a-z][a-z][a-z]*\(-[A-Za-z0-9][A-Za-z0-9]*\)*\)".*/\1/p' "$1" 2>/dev/null | head -n 1; }
( sleep 3 | luna-send-pub -n 1 -w 2500 luna://com.webos.service.settings/getSystemSettings \
	'{"keys":["localeInfo"]}' > "$SEYIR_LQ" 2>&1
  l=$(seyir_ui_of "$SEYIR_LQ")
  [ -n "$l" ] && [ "$(cat "$S/language" 2>/dev/null)" != "$l" ] && echo "$l" > "$S/language" ) </dev/null >/dev/null 2>&1 &
'''
# Without an answer, now or before, the TV's country decides where it leaves no doubt about one of Seyir's languages.
SET_LANGUAGE = r'''	SEYIR_UI=$(seyir_ui_of "$SEYIR_LQ"); SEYIR_FROM="settings service"
	[ -n "$SEYIR_UI" ] || { SEYIR_UI=$(sed -n '1s/^\([a-z][a-z][a-z]*\(-[A-Za-z0-9][A-Za-z0-9]*\)*\)$/\1/p' "$S/language" 2>/dev/null); SEYIR_FROM="kept from the last start"; }
	if [ -z "$SEYIR_UI" ]; then
		n=0 st=0.1; sleep $st 2>/dev/null || st=1
		while [ -z "$SEYIR_UI" ] && [ $n -lt 20 ] && ! grep -q '"returnValue"' "$SEYIR_LQ" 2>/dev/null; do
			sleep $st; n=$((n + 1)); [ "$st" = 1 ] && n=$((n + 9))
			SEYIR_UI=$(seyir_ui_of "$SEYIR_LQ")
		done
		SEYIR_UI=$(seyir_ui_of "$SEYIR_LQ"); SEYIR_FROM="settings service, waited"
	fi
	if [ -z "$SEYIR_UI" ]; then
		case $CC in TR) SEYIR_UI=tr-TR;; DE|AT) SEYIR_UI=de-$CC;; FR) SEYIR_UI=fr-FR;; ES|MX|AR|CO|CL|PE) SEYIR_UI=es-$CC;; RU) SEYIR_UI=ru-RU;; *) SEYIR_UI=en-US;; esac
		SEYIR_FROM="country $CC, no answer: $(tr -d '\n' < "$SEYIR_LQ" 2>/dev/null | cut -c1-120)"
	fi
	# Without the script in the middle, as browsers write it: zh-Hans-CN is zh-CN.
	SEYIR_UI=$(echo "$SEYIR_UI" | sed 's/-[A-Z][a-z][a-z][a-z]-/-/')
	case $SEYIR_UI in
		en-US) SEYIR_LANGS=en-US,en;;
		en-*) SEYIR_LANGS=$SEYIR_UI,en,en-US;;
		*-*) SEYIR_LANGS=$SEYIR_UI,${SEYIR_UI%%-*},en-US,en;;
		*) SEYIR_LANGS=$SEYIR_UI,en-US,en;;
	esac
	echo "language $SEYIR_LANGS ($SEYIR_FROM)" > "$T/language.txt"
'''


def launcher(data, url):
    # Source lines in the pinned WebOS-Chromium v1.1.38 package/run.sh. Reject any upstream changes.
    if sha256(data).hexdigest() != '0859d4038d965e3d765af6771a051d45569ccb787e5a862fb0a8c898721094ca':
        raise ValueError('Unexpected upstream launcher')
    lines = data.decode().splitlines()
    def section(start, end):
        return '\n'.join(lines[start-1:end]) + '\n'
    # Preserve the launcher's hardware detection, memory guard and app-specific private paths.
    # Leave out TV Tools, its messaging host, browser flags files, account keys and profile migration.
    script = section(1, 9) + 'umask 077\n' + section(10, 56) + ASK_LANGUAGE + section(60, 66)
    script += section(71, 71) + section(77, 81) + section(84, 90) + section(92, 94)
    script += '''mkdir -p "$S/profile/Default"
if [ ! -f "$P" ]; then
    echo '{"credentials_enable_service":false,"profile":{"password_manager_enabled":false},"autofill":{"profile_enabled":false,"credit_card_enabled":false}}' > "$P"
fi
'''
    script += FORGET + section(113, 126)
    script += section(184, 284)
    script += '''    EXT=$D/ext/seyir
    tvs() { return 0; }
'''
    script += section(312, 362) + section(392, 406)
    script += '    URL=' + url + '\n'
    script += r'''    if printf '%s' "$1" | grep -q '"demo"[[:space:]]*:[[:space:]]*true'; then
        URL="$URL#player-test"
    fi
    FULL=--kiosk
    set --
'''
    script += section(454, 457) + section(484, 516) + SET_LANGUAGE + section(517, 547) + section(550, 554) + section(556, 607)
    script = script.replace('$EXTRA "$@" ', '')
    if script.count(' $COUNTRY ') != 1:
        raise ValueError('The TV\'s language would not reach the browser')
    script = script.replace(' $COUNTRY ', ' $COUNTRY --accept-lang=$SEYIR_LANGS ')
    # The check's frame needs a process of its own, as in desktop Chromium. Without it sites ask again and again.
    if '\n\t\t--isolate-origins=https://challenges.cloudflare.com \\\n' not in script:
        raise ValueError('The verification frame would share the page\'s process')
    # Full screen with nothing of Chromium's own over it: no button to leave it when the pointer goes up, and no bar
    # about the missing sandbox, which the settings say instead.
    if script.count(' $FULL ') != 1 or script.count('FULL=') != 1:
        raise ValueError('Full screen would show the browser\'s own controls')
    subprocess.run(['sh', '-n'], input=script.encode(), check=True)
    return script.encode()


def engine(data):
    # OK on a text box opens LG's keyboard, unless it is open. Upstream (BrowserView::HandleTvRemoteKey, patches 0017
    # and 0043) also counts: after an OK that opened it, the next OK in the same page is Enter. It is not told that the
    # viewer closed the keyboard with Back, so that OK was lost. This drops the count and keeps the question whether
    # the keyboard is open: one conditional branch, right before the call that asks, becomes "nop".
    #   ldrd r1, r0, [r4, #0x2ec]   the box it was opened for, the box that got an arrow
    #   movs r5, #0 / str.w r5, [r4, #0x2f0] / cmp r1, r8 / it ne / cmpne r0, r8
    #   beq  <Enter>                -> nop
    #   bl   KeyboardShown / cmp r0, #0 / bne <Enter>
    before = bytes.fromhex('d4e9bb100025c4f8f052414518bf4045')
    after = bytes.fromhex('39f470de0028d4d1')
    branch, nop = bytes.fromhex('d8d0'), bytes.fromhex('00bf')
    if data.count(before + branch + after) != 1:
        raise ValueError('Unexpected keyboard code in the engine')
    return data.replace(before + branch + after, before + nop + after)


def archive(items):
    # A root-owned tar with explicit modes. Keep the vendor's sticky profile directory.
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode='wb', mtime=EPOCH, compresslevel=5) as gz:
        with tarfile.open(fileobj=gz, mode='w', format=tarfile.GNU_FORMAT) as tar:
            for name, (body, mode) in sorted(items.items()):
                entry = tarfile.TarInfo(name)
                entry.uid = entry.gid = 0
                entry.uname = entry.gname = 'root'
                entry.mode, entry.mtime = mode, EPOCH
                if body is None:
                    entry.type = tarfile.DIRTYPE
                    tar.addfile(entry)
                else:
                    entry.size = len(body)
                    tar.addfile(entry, io.BytesIO(body))
    return buf.getvalue()


def package():
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    if not SOURCE.is_file():
        download = f'https://github.com/sarahahzub/WebOS-Chromium/releases/download/v{RELEASE}/{VENDOR}_{RELEASE}_arm.ipk'
        tmp = SOURCE.with_suffix('.part')
        subprocess.run(['curl', '-fLsS', '--retry', '2', '-o', tmp, download], check=True)
        if sha256(tmp.read_bytes()).hexdigest() != SHA:
            raise ValueError('Incorrect download hash')
        tmp.replace(SOURCE)
    if sha256(SOURCE.read_bytes()).hexdigest() != SHA:
        raise ValueError('Unexpected WebOS-Chromium IPK')
    url = subprocess.check_output(['node', HERE/'build.mjs'], text=True).strip()
    if url != 'chrome-extension://miokfignnobjblnnhmnkfkccnpfopjjh/index.html':
        raise ValueError('Unexpected start page')
    manifest = json.loads((HERE/'manifest.json').read_text())
    version = manifest['version']
    base = 'usr/palm/applications/' + APP
    pkg = 'usr/palm/packages/' + APP
    files = {}
    # Read regular files only. No extraction, links or installation scripts from third parties.
    raw = subprocess.check_output(['ar', '-p', SOURCE, 'data.tar.gz'])
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:gz') as ipk:
        for member in ipk:
            relative = member.name.removeprefix('usr/palm/applications/' + VENDOR + '/')
            if not member.isfile() or '..' in relative.split('/') or not relative.startswith(('bin/', 'browser/', 'licenses/', 'lib/', 'fonts.conf', 'appinfo.json')):
                continue
            data = ipk.extractfile(member).read()
            if relative == 'bin/run.sh':
                data = launcher(data, url)
            if relative == 'browser/chrome':
                data = engine(data)
            if relative == 'appinfo.json':
                info = json.loads(data)
                info.update(id=APP, title=manifest['name'], vendor='Seyir', version=version, iconColor='#5146be')
                data = json.dumps(info, indent=2).encode()
            files[base + '/' + relative] = (data, member.mode & 0o755)
    # Its name follows its contents (build.mjs).
    worker = json.loads((OUT/'ext/manifest.json').read_text())['background']['service_worker']
    files[base + '/splash.png'] = ((ROOT/'app/splash.png').read_bytes(), 0o644)
    for name in ['icon.png', 'largeIcon.png']:
        files[f'{base}/{name}'] = ((HERE/'icon.png').read_bytes(), 0o644)
    for name in ['index.html', 'home.css', 'home.js', 'ads.json', 'content.js', 'every-frame.js', worker, 'logo.svg', 'manifest.json', 'THIRD-PARTY.txt', 'sample.webm']:
        files[f'{base}/ext/seyir/{name}'] = ((OUT/'ext'/name).read_bytes(), 0o644)
    files[base + '/licenses/Seyir.txt'] = ((ROOT/'LICENSE').read_bytes(), 0o644)
    files[base + '/licenses/ENGINE.txt'] = (NOTICE.encode(), 0o644)
    files[base + '/data'] = (None, 0o1777)
    files[pkg + '/packageinfo.json'] = (json.dumps(dict(id=APP, app=APP, version=version, services=[])).encode(), 0o644)
    for name in list(files):
        for directory in Path(name).parents:
            if str(directory) != '.':
                files.setdefault(str(directory), (None, 0o755))
    for name in ['appinfo.json', 'bin/run', 'bin/run.sh', 'browser/chrome', 'licenses/LICENSE', 'licenses/chromium-credits.html.gz']:
        if not files[base + '/' + name][0]:
            raise ValueError(name)
    kib = sum(len(body) for body, _ in files.values() if body) // 1024 + 1
    control = f"""Package: {APP}
Version: {version}
Section: misc
Priority: optional
Architecture: arm
Installed-Size: {kib}
Maintainer: Cemre Onur Bas
Description: Seyir, a web browser made for the TV remote
webOS-Package-Format-Version: 2
webOS-Packager-Version: x.y.x
"""
    dest = OUT/f'{APP}_{version}_arm.ipk'
    # webOS expects bare ar member names (no trailing slash).
    with dest.with_suffix('.part').open('wb') as f:
        f.write(b'!<arch>\n')
        for name, body in [('debian-binary', b'2.0\n'), ('control.tar.gz', archive({'control': (control.encode(), 0o644)})), ('data.tar.gz', archive(files))]:
            f.write(f'{name:<16}{EPOCH:<12}{0:<6}{0:<6}{0o100644:<8o}{len(body):<10}`\n'.encode())
            f.write(body)
            if len(body) % 2:
                f.write(b'\n')
    dest.with_suffix('.part').replace(dest)
    print(dest, sha256(dest.read_bytes()).hexdigest())


if __name__ == '__main__':
    package()
