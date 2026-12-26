"""What Seyir adds to the start script: the language question to the TV, with a stand-in for LG's settings service, and
the engine's own lists of visited pages, which go."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from package import ASK_LANGUAGE, FORGET, SET_LANGUAGE  # noqa: E402


def answer(reply, country='US', kept=None):
    """What Chromium is told, where that came from, and what is kept for the next start."""
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        (root/'luna-send-pub').write_text('#!/bin/sh\ncat <<"X"\n' + reply + '\nX\n')
        (root/'luna-send-pub').chmod(0o755)
        # The service's answer comes at once here; on a TV "sleep 3" only keeps the pipe open.
        (root/'S').mkdir()
        if kept:
            (root/'S/language').write_text(kept + '\n')
        script = f'T={root}; S={root}/S; CC={country}\n' + ASK_LANGUAGE.replace('sleep 3', 'sleep 0') + 'wait\n' + SET_LANGUAGE + '\necho "$SEYIR_LANGS"'
        told = subprocess.run(['sh', '-c', script], env={**os.environ, 'PATH': f'{root}:{os.environ["PATH"]}'}, capture_output=True, text=True, check=True)
        assert told.stderr == '', told.stderr
        after = root/'S/language'
        return told.stdout.strip(), (root/'language.txt').read_text().split('(')[1][:16], after.read_text().strip() if after.exists() else None


def settings(ui):
    return '{"method":"getSystemSettings","settings":{"localeInfo":{"locales":{"UI":"%s","TV":"en-GB","FMT":"de-DE"},"keyboards":["en"]}},"returnValue":true}' % ui


DENIED = '{"returnValue":false,"errorCode":-1,"errorText":"Access denied"}'
assert answer(settings('tr-TR')) == ('tr-TR,tr,en-US,en', 'settings service', 'tr-TR')
assert answer(settings('de-DE'), 'TR', 'tr-TR') == ('de-DE,de,en-US,en', 'settings service', 'de-DE')
assert answer(settings('en-US'), 'TR')[0] == 'en-US,en'
assert answer(settings('en-GB'), 'TR')[0] == 'en-GB,en,en-US'
assert answer(settings('zh-Hans-CN'))[0] == 'zh-CN,zh,en-US,en'
assert answer(DENIED, 'US', 'fr-FR') == ('fr-FR,fr,en-US,en', 'kept from the la', 'fr-FR')
assert answer(DENIED, 'TR') == ('tr-TR,tr,en-US,en', 'country TR, no a', None)
assert answer(DENIED, 'US') == ('en-US,en', 'country US, no a', None)
# What is not a language never reaches the command line.
assert answer(settings('tr-TR --no-such'), 'US')[0] == 'en-US,en'
print("OK: the TV's language, the one kept, and its country without an answer")

with tempfile.TemporaryDirectory() as folder:
    # Without a profile nothing is removed from where the script happens to be.
    (Path(folder)/'History').write_text('x')
    subprocess.run(['sh', '-c', f'cd {folder}; S={folder}\n{FORGET}'], stderr=subprocess.DEVNULL)
    assert (Path(folder)/'History').exists()
    profile = Path(folder)/'profile/Default'
    for name in ['Sessions', 'Sessions_Encrypted', 'Session Storage', 'Local Storage', '../segmentation_platform']:
        (profile/name).mkdir(parents=True)
    lists = ['History', 'History-journal', 'Visited Links', 'Favicons', 'Top Sites', 'Shortcuts', 'Network Action Predictor', 'Sessions/Tabs_1', 'Sessions_Encrypted/Tabs_1', '../segmentation_platform/ukm_db']
    kept = ['Cookies', 'Local Storage/log', 'Preferences', 'Session Storage/log']
    for name in lists + kept:
        (profile/name).write_text('x')
    subprocess.run(['sh', '-ec', f'S={folder}\n{FORGET}'], check=True)
    assert sorted(str(path.relative_to(profile)) for path in profile.parent.rglob('*') if path.is_file()) == sorted(kept)
print("OK: the engine's lists of visited pages go at a start; cookies and Seyir's own history stay")
