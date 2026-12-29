"""공개 준비 점검: 머리말 태그(링크 미리보기), 개인정보·이용안내 페이지, 맨 아래 링크, 오래된 브라우저 안내, 외부 요청/쿠키.
빌드된 docs/ 를 그대로 복사해 127.0.0.1:8766 에 띄워서 본다 (run.sh 가 띄우는 8765 와는 별개)."""
import sys, asyncio, re, os, json, shutil, struct, subprocess, tempfile, time, traceback
from html.parser import HTMLParser
from playwright.async_api import async_playwright

S = sys.argv[1]; ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PUB = '/home/claude/work/pub'; BASE = 'http://127.0.0.1:8766/'
errors = []; results = []
def ok(name, cond=True, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ') + name + (' :: ' + str(extra) if extra and not cond else ''), flush=True)

class Head(HTMLParser):
    """어느 태그가 <head> 안에 있고 어느 것이 <body> 안에 있는지 나눠 담는다"""
    def __init__(self):
        super().__init__(); self.where = None; self.head = []; self.body = []; self.html_lang = None; self.title = ''; self._t = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'html': self.html_lang = a.get('lang')
        elif tag == 'head': self.where = 'head'
        elif tag == 'body': self.where = 'body'
        elif tag in ('title', 'meta', 'link', 'style'):
            (self.head if self.where == 'head' else self.body).append((tag, a))
            if tag == 'title': self._t = True
    def handle_endtag(self, tag):
        if tag == 'head': self.where = None
        if tag == 'title': self._t = False
    def handle_data(self, d):
        if self._t: self.title += d
def parse(path):
    p = Head(); p.feed(open(path, encoding='utf-8').read()); return p
def meta(p, key, val='name'):
    return {(a.get(val)): a.get('content') for t, a in p.head if t == 'meta' and a.get(val)}.get(key)
def png_size(path):
    b = open(path, 'rb').read(32); return struct.unpack('>II', b[16:24]) if b[:8] == b'\x89PNG\r\n\x1a\n' else None

async def new_page(ctx, nick='테스터', lang='ko'):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    await pg.goto(BASE + 'index.html'); await pg.fill('#nick', nick); await pg.press('#nick', 'Enter')
    await pg.click(f'.tile.lang[lang="{lang}"]'); await pg.wait_for_selector('.lobby')
    return pg

async def main():
    # ---- 1. 빌드 결과의 머리말 ----
    doc = os.path.join(ROOT, 'docs', 'index.html'); p = parse(doc)
    ok('built page: <html lang="ko">', p.html_lang == 'ko', p.html_lang)
    ok('built page: title/meta/link/style are all inside <head>', p.body == [] and len(p.head) > 8, [t for t, _ in p.body])
    ok('title is 카타', p.title == '카타', p.title)
    d = meta(p, 'description') or ''
    ok('description exists (30–200 chars)', 30 <= len(d) <= 200, len(d))
    ok('open graph basics', meta(p, 'og:type', 'property') == 'website' and meta(p, 'og:site_name', 'property') and meta(p, 'og:title', 'property') and meta(p, 'og:description', 'property') and meta(p, 'og:locale', 'property') == 'ko_KR')
    ok('twitter card is the large-image type', meta(p, 'twitter:card') == 'summary_large_image' and meta(p, 'twitter:title') and meta(p, 'twitter:description'))
    ok('theme-color matches the dark background', meta(p, 'theme-color') == '#0d1014')
    ok('no og:image while site.json url is empty (relative image links break previews)', meta(p, 'og:image', 'property') is None and meta(p, 'og:url', 'property') is None and not any(t == 'link' and a.get('rel') == 'canonical' for t, a in p.head))
    ok('favicon + stylesheet(s) present in head', any(t == 'link' and a.get('rel') == 'icon' for t, a in p.head) and any(t == 'style' for t, _ in p.head))
    ok('shared files are next to the page', all(os.path.exists(os.path.join(ROOT, 'docs', f)) for f in ('privacy.html', 'assets/kata-social-1280x640.png')) and os.path.exists(os.path.join(ROOT, 'dist', 'privacy.html')))
    ok('social image is 1280x640', png_size(os.path.join(ROOT, 'docs', 'assets', 'kata-social-1280x640.png')) == (1280, 640))

    # 주소를 적으면 절대 주소 태그가 붙는다 (프로젝트를 복사해서 따로 빌드)
    tmp = tempfile.mkdtemp(dir='/home/claude/work'); proj = os.path.join(tmp, 'k')
    shutil.copytree(ROOT, proj, ignore=shutil.ignore_patterns('__pycache__', 'dist', 'docs', '.git'))
    for url, want in (('https://example.github.io/kata', 'https://example.github.io/kata/'), ('https://kata.example/', 'https://kata.example/')):
        json.dump({'url': url}, open(os.path.join(proj, 'site.json'), 'w'))
        r = subprocess.run([sys.executable, os.path.join(proj, 'tools', 'build.py')], capture_output=True, text=True)
        q = parse(os.path.join(proj, 'docs', 'index.html'))
        can = [a.get('href') for t, a in q.head if t == 'link' and a.get('rel') == 'canonical']
        ok(f'site.json url {url!r} → canonical / og:url / og:image / twitter:image', r.returncode == 0 and can == [want] and meta(q, 'og:url', 'property') == want and meta(q, 'og:image', 'property') == want + 'assets/kata-social-1280x640.png' and meta(q, 'twitter:image') == want + 'assets/kata-social-1280x640.png' and meta(q, 'og:image:width', 'property') == '1280', (r.stderr[-200:], can))
    shutil.rmtree(tmp, ignore_errors=True)

    # ---- 2. 브라우저에서 본다 ----
    shutil.rmtree(PUB, ignore_errors=True); shutil.copytree(os.path.join(ROOT, 'docs'), PUB)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '--bind', '127.0.0.1'], cwd=PUB, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as pw:
            b = await pw.chromium.launch()
            hosts = set(); ctx = await b.new_context(viewport={'width': 1280, 'height': 720}, color_scheme='dark', locale='ko-KR')
            ctx.on('request', lambda r: hosts.add(re.sub(r'^https?://([^/:]+).*', r'\1', r.url)) if r.url.startswith('http') else None)
            await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
            pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
            await pg.goto(BASE + 'index.html')
            ok('first screen (nickname) already shows the footer link', await pg.locator('#foot:not([hidden]) #privacy-link').count() == 1)
            ok('document language is ko', await pg.evaluate("document.documentElement.lang") == 'ko')
            await pg.fill('#nick', '테스터'); await pg.press('#nick', 'Enter'); await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby')
            link = pg.locator('#privacy-link')
            ok('footer: privacy link opens in a new tab, safely', await link.get_attribute('href') == 'privacy.html' and await link.get_attribute('target') == '_blank' and 'noopener' in (await link.get_attribute('rel')))
            ok('footer: text + version', (await pg.inner_text('#foot')).replace('\n', ' ') == '개인정보·이용안내 · 카타 v1.1', await pg.inner_text('#foot'))
            ok('footer sits below the content, inside the page width', await pg.evaluate("(() => { const f = document.getElementById('foot').getBoundingClientRect(), v = document.getElementById('view').getBoundingClientRect(); return f.top >= v.bottom - 1 && f.left >= 0 && f.right <= innerWidth })()"))
            await pg.screenshot(path=S + '/l01lobby-footer.png', full_page=True)
            async with ctx.expect_page() as newp: await link.click()
            pp = await newp.value; await pp.wait_for_load_state()
            ok('link opens the privacy page', pp.url.endswith('/privacy.html'), pp.url)
            vis = await pp.evaluate("[...document.querySelectorAll('section[data-l]')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.dataset.l)")
            ok('privacy page opens in the site language (ko from saved setting)', vis == ['ko'], vis)
            ok('privacy page title/lang', 'Privacy' in await pp.title() and await pp.evaluate("document.documentElement.lang") == 'ko')
            await pp.screenshot(path=S + '/l02privacy-ko.png', full_page=True)
            for k, h1, lang_attr in [('en', 'Privacy & terms', 'en'), ('ja', 'プライバシーと利用案内', 'ja'), ('zh', '隐私与使用说明', 'zh-Hans'), ('ko', '개인정보·이용안내', 'ko')]:
                await pp.click(f'.lang button[data-k="{k}"]')
                vis = await pp.evaluate("[...document.querySelectorAll('section[data-l]')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.dataset.l)")
                h = await pp.evaluate("[...document.querySelectorAll('section[data-l]')].find(s => getComputedStyle(s).display !== 'none').querySelector('h1').textContent")
                ok(f'privacy page language button {k}', vis == [k] and h == h1 and await pp.evaluate("document.documentElement.lang") == lang_attr and await pp.get_attribute(f'.lang button[data-k="{k}"]', 'aria-pressed') == 'true', (vis, h))
            mails = await pp.evaluate("[...document.querySelectorAll('section[data-l]')].map(s => [...s.querySelectorAll('a')].filter(a => a.href.startsWith('mailto:')).map(a => a.textContent).join()).join('|')")
            ok('every language shows the contact email as a mailto link', mails == '|'.join(['03asdf19@gmail.com'] * 4), mails)
            ok('all four languages have the same number of sections', await pp.evaluate("[...document.querySelectorAll('section[data-l]')].map(s => s.querySelectorAll('h2').length).join()") == '7,7,7,7')
            ok('google privacy link is safe', await pp.evaluate("[...document.querySelectorAll('a[href^=\"https://\"]')].every(a => a.target === '_blank' && a.rel.includes('noopener'))"))
            await pp.close()
            pq = await ctx.new_page(); await pq.goto(BASE + 'privacy.html?lang=ja')
            ok('?lang= picks the language', await pq.evaluate("[...document.querySelectorAll('section[data-l]')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.dataset.l)") == ['ja'])
            await pq.click('a.back:visible'); await pq.wait_for_selector('#nick, .lobby'); ok('back link returns to the site', pq.url.endswith('/index.html'), pq.url); await pq.close()

            # 게임 중에는 아래 줄을 감추고, 돌아오면 다시 보인다
            await pg.evaluate("go('play', {id:'aim'})"); await pg.wait_for_selector('.arena')
            ok('footer hidden while playing', await pg.evaluate("document.getElementById('foot').hidden") is True)
            await pg.click('#quit'); await pg.wait_for_selector('.lobby, .pg')
            ok('footer back after leaving the game', await pg.evaluate("document.getElementById('foot').hidden") is False)

            # 모든 화면 한 바퀴: 외부 요청은 글꼴뿐, 쿠키 없음, 저장 키는 모두 chalna. 로 시작
            for scr, prm in [('daily', {}), ('ranked', {}), ('friend', {}), ('ai', {}), ('practice', {})]:
                await pg.evaluate("([s, p]) => go(s, p)", [scr, prm]); await pg.wait_for_timeout(120)
            ok('footer visible on every lobby tab', await pg.evaluate("document.getElementById('foot').hidden") is False)
            ok('no cookies', await ctx.cookies() == [] and await pg.evaluate("document.cookie") == '', await ctx.cookies())
            keys = await pg.evaluate("Object.keys(localStorage)")
            ok('everything stored is under chalna.*', keys and all(k.startswith('chalna.') for k in keys), keys)
            ok('only fonts are requested outside this site', hosts <= {'127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com'}, hosts)

            # 화면 크기: 옆으로 안 밀리고, 아래 줄이 넘치지 않는다
            for w, h_ in [(1280, 720), (1024, 600)]:
                await pg.set_viewport_size({'width': w, 'height': h_}); await pg.evaluate("go('practice')"); await pg.wait_for_selector('.lobby, .pg')
                info = await pg.evaluate("(() => { const f = document.getElementById('foot').getBoundingClientRect(); return {sw: document.documentElement.scrollWidth, iw: innerWidth, fr: f.right, fl: f.left} })()")
                ok(f'{w}x{h_}: no sideways scroll, footer inside width', info['sw'] <= info['iw'] and info['fl'] >= 0 and info['fr'] <= info['iw'], info)
            await pg.evaluate("document.documentElement.setAttribute('data-theme','light')"); await pg.screenshot(path=S + '/l03lobby-light.png', full_page=True)
            await pg.evaluate("document.documentElement.removeAttribute('data-theme')")

            # 네 언어의 아래 줄 글자
            for lang, want in [('en', 'Privacy & terms · Kata v1.1'), ('ja', 'プライバシーと利用案内 · Kata v1.1'), ('zh', '隐私与使用说明 · Kata v1.1')]:
                c2 = await b.new_context(viewport={'width': 1280, 'height': 720}, locale='ko-KR'); await c2.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
                p2 = await new_page(c2, lang=lang); txt = (await p2.inner_text('#foot')).replace('\n', ' ')
                ok(f'footer text in {lang}', txt == want, txt); await c2.close()
            await ctx.close()

            # ---- 3. 오래된 브라우저 안내 ----
            async def banner(init, locale):
                c3 = await b.new_context(locale=locale, viewport={'width': 1280, 'height': 720}); await c3.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
                if init: await c3.add_init_script(init)
                p3 = await c3.new_page(); p3.on('pageerror', lambda e: None); await p3.goto(BASE + 'index.html'); await p3.wait_for_timeout(300)
                t = await p3.evaluate("(() => { const d = document.getElementById('oldbrowser'); return d && [d.textContent, d.getAttribute('role'), d.getBoundingClientRect().top >= 0 && d.getBoundingClientRect().height > 20] })()")
                await c3.close(); return t
            ok('modern browser: no warning banner', await banner(None, 'ko-KR') is None)
            t = await banner("delete Element.prototype.replaceChildren", 'ko-KR'); ok('no replaceChildren → Korean warning at the top', t and '최신 버전' in t[0] and t[1] == 'alert' and t[2], t)
            t = await banner("const s = CSS.supports.bind(CSS); CSS.supports = (...a) => /color-mix/.test(a.join()) ? false : s(...a)", 'en-US'); ok('no color-mix → English warning', t and 'latest Chrome' in t[0], t)
            t = await banner("delete window.PointerEvent", 'ja-JP'); ok('no PointerEvent → Japanese warning', t and '最新版' in t[0], t)
            t = await banner("delete Element.prototype.replaceChildren", 'zh-CN'); ok('Chinese warning', t and '最新版' in t[0], t)
            t = await banner("delete Element.prototype.replaceChildren", 'fr-FR'); ok('other languages fall back to English', t and 'latest Chrome' in t[0], t)

            # ---- 4. 자바스크립트를 꺼도 개인정보 페이지는 읽힌다 ----
            c4 = await b.new_context(java_script_enabled=False); p4 = await c4.new_page(); await p4.goto(BASE + 'privacy.html')
            ok('privacy page without JavaScript shows all four languages', await p4.locator('section[data-l]:visible').count() == 4)
            await c4.close(); await b.close()
        ok('no page errors', not errors, errors[:3])
    finally:
        srv.terminate()

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); results.append(('crashed', False, ''))
bad = [n for n, c, _ in results if not c]
print('ERRORS:', errors[:5]); print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', bad)
