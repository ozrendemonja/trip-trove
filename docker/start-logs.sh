#!/bin/sh
set -eu
cd "$(dirname "$0")"

fail() {
    printf 'Local logging: %s\n' "$1" >&2
    exit 1
}

compose() {
    docker compose --env-file .env -f docker-compose.yml -f compose.logs.yml "$@"
}

check_ports() {
    ui=$(docker port "$grafana")
    collector=$(docker port "$alloy")
    storage=$(docker port "$loki")
    if [ "$ui" != '3000/tcp -> 127.0.0.1:3000' ] || [ -n "$collector$storage" ]; then
        compose stop grafana alloy loki
        fail 'Unexpected log port publication. Only 127.0.0.1:3000 is allowed.'
    fi
}

check_ui() {
    # Git for Windows curl can validate the configured leaf directly with OpenSSL.
    CURL_SSL_BACKEND=openssl curl -q --noproxy '*' -fsS --cacert "$certificate" \
        --connect-timeout 3 --max-time 5 "$@" https://127.0.0.1:3000/api/health >/dev/null
}

repair_rancher_forwarding() (
    # host-switch can select Grafana's isolated address at container start.
    # Start on logs-ui alone, then reattach the only network shared with Loki.
    private=$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.NetworkID}}{{end}}' "$loki")
    docker network disconnect "$private" "$grafana"
    trap 'docker network connect --alias grafana "$private" "$grafana" || exit 1' EXIT
    docker restart "$grafana" >/dev/null
    check_ui --retry 15 --retry-delay 2 --retry-all-errors --retry-max-time 30
)

case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in
    unix://*|npipe://*) ;;
    *) fail 'Use the local Docker engine on the browser host, not a remote or dev container daemon.' ;;
esac
command -v curl >/dev/null || fail 'curl is required.'
compose config --quiet
certificate=$(sh ./observability/check-host.sh --print-cert-path)
compose up -d --build --wait --wait-timeout 90 backend frontend loki alloy grafana

grafana=$(compose ps -q grafana)
loki=$(compose ps -q loki)
alloy=$(compose ps -q alloy)
check_ports

status=0
check_ui || status=$?
case "$status" in
    0) ;;
    7|28|35|56)
        if [ "${OS:-}" != Windows_NT ] || ! command -v rdctl >/dev/null; then
            fail 'Grafana is healthy inside Docker but unreachable on the host.'
        fi
        printf 'Retrying Rancher Desktop forwarding on the UI network...\n'
        repair_rancher_forwarding
        check_ports
        check_ui
        ;;
    *) fail 'Grafana HTTPS check failed. Check the certificate and the host binding.' ;;
esac

compose exec -T grafana curl -q --noproxy '*' -fs --max-time 4 --retry 30 --retry-delay 2 \
    --retry-all-errors --retry-max-time 60 http://loki:3100/ready >/dev/null \
    || fail 'Grafana cannot reach a ready Loki on logs-private.'
curl -q --noproxy '*' -fs --max-time 4 --retry 60 --retry-delay 2 --retry-all-errors \
    --retry-max-time 120 http://127.0.0.1:8081/actuator/health >/dev/null \
    || fail 'Backend not ready. Check the application database and backend status.'
curl -q --noproxy '*' -fs --max-time 5 http://127.0.0.1:8085/ >/dev/null \
    || fail 'Frontend not ready on port 8085.'

printf 'Trip Trove: http://localhost:8085/\nRequests: https://127.0.0.1:3000/d/triptrove-requests/requests\n'
