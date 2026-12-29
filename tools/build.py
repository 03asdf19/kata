#!/usr/bin/env python3
"""전체를 HTML 파일 하나로 묶는다: dist/kata.html(PC에서 더블클릭), docs/index.html(GitHub Pages).
제목·메타·글꼴 같은 머리말 태그는 <head>로 옮기고, 개인정보 페이지와 공유 이미지도 함께 복사한다.
site.json 의 "url"에 사이트 주소(예: https://아이디.github.io/kata/)를 적으면 링크 미리보기용 og:url / og:image / canonical 이 붙는다."""
import json, pathlib, re, shutil

root = pathlib.Path(__file__).resolve().parent.parent

def read(rel):
    return (root / rel).read_text(encoding="utf-8")

def game_ids():
    src = re.sub(r"/\*.*?\*/|//[^\n]*", "", read("games/index.js"), flags=re.S)
    return re.findall(r"""["']([a-z][a-z0-9_]*)["']""", src)

def inline(rel):
    return "<script>\n" + read(rel).replace("</script", "<\\/script") + "\n</script>\n"

SOCIAL = "assets/logo/kata-social-1280x640.png"
HEAD_TAG = re.compile(r"<title>.*?</title>|<meta [^>]*>|<link [^>]*>|<style>.*?</style>", re.S)

def site_url():
    try:
        u = json.loads(read("site.json")).get("url", "").strip()
    except (OSError, ValueError):
        return ""
    return u if not u or u.endswith("/") else u + "/"

def share_tags(url):
    if not url:
        return ""
    return (f'<link rel="canonical" href="{url}">'
            f'<meta property="og:url" content="{url}">'
            f'<meta property="og:image" content="{url}assets/kata-social-1280x640.png">'
            '<meta property="og:image:width" content="1280"><meta property="og:image:height" content="640">'
            '<meta property="og:image:alt" content="카타 Kata 로고">'
            f'<meta name="twitter:image" content="{url}assets/kata-social-1280x640.png">')

def build():
    page = read("index.html")
    page = page.replace('<link rel="stylesheet" href="core/style.css">', "<style>\n" + read("core/style.css") + "\n</style>")
    heads = []
    def pull(m):
        heads.append(m.group(0).strip())
        return ""
    page = HEAD_TAG.sub(pull, page)          # 스크립트를 끼워 넣기 전에 해야 스크립트 안의 글자와 섞이지 않는다
    page = re.sub(r'<script src="((?:core/[a-z0-9_]+|config)\.js)"></script>\n?', lambda m: inline(m.group(1)), page)
    games = "".join(inline(f"games/{g}.js") for g in game_ids() if (root / "games" / f"{g}.js").exists())
    page = page.replace('<script src="games/index.js"></script>', games + inline("games/index.js"))
    html = ('<!doctype html>\n<html lang="ko"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            '<style>body{margin:0}[hidden]{display:none!important}</style>\n'
            + "\n".join(heads) + "\n" + share_tags(site_url()) + '\n</head><body>\n' + page.strip() + "\n</body></html>\n")
    out = root / "dist" / "kata.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(html, encoding="utf-8")
    pages = root / "docs" / "index.html"
    pages.parent.mkdir(exist_ok=True)
    pages.write_bytes(out.read_bytes())
    for target in (root / "docs", root / "dist"):            # 개인정보 페이지는 사이트 옆에 두고, 공유 이미지는 docs에만 둔다
        shutil.copyfile(root / "privacy.html", target / "privacy.html")
    (root / "docs" / "assets").mkdir(exist_ok=True)
    shutil.copyfile(root / SOCIAL, root / "docs" / "assets" / "kata-social-1280x640.png")
    return out

if __name__ == "__main__":
    print("built:", build())
