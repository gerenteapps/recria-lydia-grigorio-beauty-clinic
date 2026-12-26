#!/usr/bin/env bash
# Smoke do sistema gerado: sobe o build de produção (`next start`, como na Vercel não há
# standalone) numa porta própria e confere as rotas que não precisam de login. Rodar depois de
# `npm run build`. Não escreve no banco.
#
#   bash scripts/smoke.sh              # porta 3500
#   PORTA=3601 bash scripts/smoke.sh
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
PORTA="${PORTA:-3500}"
BASE="http://127.0.0.1:$PORTA"
LOG="$(mktemp -t sistema-smoke.XXXXXX)"
trap 'if [ -n "${PID:-}" ]; then pkill -TERM -P "$PID" 2>/dev/null || true; kill "$PID" 2>/dev/null || true; fi; rm -f "$LOG"' EXIT

[ -d "$RAIZ/.next" ] || { echo "FALHOU  .next não existe: rode npm run build"; exit 1; }
if curl -fsS -o /dev/null "$BASE/api/healthz" 2>/dev/null; then
  echo "FALHOU  já há algo na porta $PORTA; use PORTA=<outra>"; exit 1
fi

(cd "$RAIZ" && exec npx next start -p "$PORTA" -H 127.0.0.1 > "$LOG" 2>&1) &
PID=$!

for _ in $(seq 1 60); do
  curl -fsS -o /dev/null "$BASE/api/healthz" 2>/dev/null && break
  sleep 0.5
done

falhas=0
confere() { # nome, comando que precisa dar certo
  if eval "$2"; then echo "OK      $1"; else echo "FALHOU  $1"; falhas=$((falhas + 1)); fi
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
cabecalho() { curl -s -D - -o /dev/null "$1" | tr -d '\r' | grep -i "^$2:" | head -1; }

confere "GET /api/healthz 200 com ok:true" '[ "$(curl -fsS "$BASE/api/healthz" | grep -c "\"ok\":true")" = "1" ]'
confere "GET /entrar 200" '[ "$(status "$BASE/entrar")" = "200" ]'
confere "GET /criar-conta 200" '[ "$(status "$BASE/criar-conta")" = "200" ]'
confere "GET / sem sessão → 307 para /entrar" '[ "$(status "$BASE/")" = "307" ] && curl -s -o /dev/null -w "%{redirect_url}" "$BASE/" | grep -q "/entrar"'
confere "GET /crm sem sessão → /entrar?proximo=%2Fcrm" 'curl -s -o /dev/null -w "%{redirect_url}" "$BASE/crm" | grep -q "proximo=%2Fcrm"'
confere "CSP com frame-ancestors '"'"'self'"'"' + Studio" 'cabecalho "$BASE/entrar" content-security-policy | grep -q "frame-ancestors '"'"'self'"'"' http"'
confere "sem X-Frame-Options" '[ -z "$(cabecalho "$BASE/entrar" x-frame-options)" ]'
confere "X-Content-Type-Options nosniff" 'cabecalho "$BASE/entrar" x-content-type-options | grep -qi nosniff'
confere "GET /auth/sair → 405" '[ "$(status "$BASE/auth/sair")" = "405" ]'
confere "GET /api/tarefas/automacoes → 405 (só POST)" '[ "$(status "$BASE/api/tarefas/automacoes")" = "405" ]'
confere "POST /api/tarefas/automacoes sem Bearer → 401 ou 503" 'c="$(status -X POST "$BASE/api/tarefas/automacoes")"; [ "$c" = "401" ] || [ "$c" = "503" ]'

if [ "$falhas" -gt 0 ]; then
  echo "--- log do servidor"; tail -30 "$LOG"
  exit 1
fi
echo "smoke OK em $BASE"
