#!/bin/sh
set -eu

fail() {
    printf 'Observability preflight: %s\n' "$1" >&2
    exit 1
}

cd "$(dirname "$0")/.."
checkout=$(cd .. && pwd -P)

version=$(docker version --format '{{.Server.Version}}') || fail 'Cannot query the Docker server.'
major=${version%%.*}
case "$major" in
    ''|*[!0-9]*) fail 'Cannot determine the Docker Engine version.' ;;
esac
case "$version" in
    28.0.0-*) fail 'A released Docker Engine 28.0.0 or newer is required.' ;;
esac
[ "$major" -ge 28 ] || fail 'Docker Engine 28.0.0 or newer is required for loopback port isolation.'

# Let Compose resolve .env and shell overrides. Only retain the observability directory.
secrets_dir=$(docker compose --env-file .env -f docker-compose.yml -f compose.logs.yml config --environment \
    | sed -n 's/^OBS_SECRETS_DIR=//p' | tr -d '\r')
case "$secrets_dir" in
    # Compose on Windows needs C:/..., but Git Bash checks the files via /c/...
    [A-Za-z]:/*) secrets_dir=$(cygpath -u "$secrets_dir") || fail 'Invalid Windows secrets path.' ;;
    /*) ;;
    *) fail 'Set OBS_SECRETS_DIR to an absolute directory outside the checkout.' ;;
esac
secrets_dir=$(cd "$secrets_dir" && pwd -P) || fail 'Cannot access OBS_SECRETS_DIR.'
case "$secrets_dir/" in
    "$checkout/"*) fail 'OBS_SECRETS_DIR must be outside the checkout.' ;;
esac
for name in grafana.pem grafana-key.pem admin-password secret-key; do
    file="$secrets_dir/$name"
    if [ ! -f "$file" ] || [ -L "$file" ] || [ ! -s "$file" ] || [ ! -r "$file" ]; then
        fail "$name must be a readable, nonempty regular file, not a symlink."
    fi
done

# Trust is checked separately in the host browser against its approved CA.
command -v openssl >/dev/null || fail 'OpenSSL is required to check the TLS certificate.'
certificate="$secrets_dir/grafana.pem"
openssl x509 -in "$certificate" -noout -checkend 0 >/dev/null 2>&1 \
    || fail 'grafana.pem is unreadable, invalid, or expired.'
LC_ALL=C openssl x509 -in "$certificate" -noout -checkip 127.0.0.1 2>/dev/null \
    | grep -Fxq 'IP 127.0.0.1 does match certificate' \
    || fail 'grafana.pem must include IP SAN 127.0.0.1.'

if [ "${1:-}" = --print-cert-path ]; then
    printf '%s\n' "$certificate"
fi
