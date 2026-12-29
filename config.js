/* 서버 연결 설정. 공개해도 되는 값만 넣는다. 비워 두면 서버 기능(전체 순위)은 꺼진다.
   값은 Supabase 대시보드 → Connect 에서 복사: Project URL 과 Publishable key (sb_publishable_ 로 시작).
   sb_secret_ 키, service_role 키, DB 비밀번호는 절대 여기에 넣지 않는다 (넣으면 core/server.js 가 거부한다). */
window.KATA_SERVER = window.KATA_SERVER || {
  url: "https://vvefrfwkmnpvhmqbfykh.supabase.co",
  key: "sb_publishable_wYS3L7QbUEcR-jveyEsqIQ__ZSJScYZ"
};
