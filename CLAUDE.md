# 카타(Kata) 작업 규칙

- `index.html`과 `core/`는 고정이다. 사용자가 디자인이나 방식 변경을 분명히 요청할 때만 고치고, 그때는 `python3 tools/check.py --relock`.
- 게임 추가는 `python3 tools/new-game.py <id>` 후 `games/<id>.js`만 작업한다. 사용자가 원한 게임만 넣는다.
- 둘이 선택을 주고받는 게임은 `duel: true` (README의 "1대1 대결 게임"). 이 기능은 코어에 이미 있으니 코어를 더 고칠 필요 없다.
- 규칙, 점수 방향, 끝나는 조건이 불분명하면 먼저 묻는다.
- 4개 언어(ko, zh, ja, en) 문구를 모두 채운다. 게임 도구는 `README.md` 참고.
- 끝나면 `python3 tools/check.py`가 통과해야 하고, 새 게임은 실제로 끝까지 플레이해 점수가 나오는지 확인한다.
- 이름은 카타(Kata). 로고는 `core/arena.js`의 `logo()`와 `assets/logo/`(README의 "이름과 로고"). `chalna.` 저장 키, 방 이름, 데일리 시드는 기록이 사라지므로 바꾸지 않는다.
- 게시: 기존 주소 https://claude.ai/artifact/5pjgswmmWPjhEjh6GcouDz 를 `url`로 업데이트. 페이지는 `index.html`, `files`에 `config.js`, `supabase/schema.sql`, `core/*`, `games/*.js`, `README.md`, `CLAUDE.md`, `template/game.js`, `privacy.html`, `site.json`. `capabilities`는 생략(room 유지).
- `docs/index.html`은 build.py가 만드는 GitHub Pages용 파일이다. 직접 고치지 않는다. 사이트 주소는 `site.json`, 개인정보 문서는 `privacy.html`(서버·광고·분석을 붙이면 먼저 고친다).
- 서버(Supabase): `config.js`(공개 키만), `core/server.js`, `supabase/schema.sql`(README의 "서버 연결"). 비밀 키·service_role·DB 비밀번호는 어디에도 쓰지 않는다. 솔로 게임을 추가하면 `schema.sql`의 `game_rules`에도 한 줄 더한다(`tools/check.py`가 확인).
- `tools/`는 게시본에 없다. 없으면 zip을 받거나 README의 규칙대로 다시 만든다.
