# Trip Trove Backend

Spring Boot 4.2 REST API using Spring MVC, Jackson 3 and PostgreSQL. Persistence
uses Spring Data JPA and Hibernate. Liquibase owns the schema.

## Local Setup

Requirements: JDK 25, PostgreSQL, and Docker for integration tests. Use the
included Gradle wrapper; a separate Gradle installation is not required.

The default `dev` profile connects to `localhost:5432`, database `triptrove`,
with username and password `triptrove`. Override `DB_HOST`, `DB_NAME`, `DB_USER`,
and `DB_PASS` when needed.

From this directory, start the API with:

```sh
./gradlew bootRun
```

Liquibase applies database migrations at startup. The API is available at
`http://localhost:8080`, Swagger UI at `http://localhost:8080/swagger-ui/index.html`,
and the OpenAPI document at `http://localhost:8080/api-docs`.

Send `x-api-version: 1` on application requests. Spring MVC matches the exact
version: missing or unsupported values (including `1.0` and `v1`) do not match
the v1 routes. Swagger UI, OpenAPI and browser preflight requests do not need
this header.

## Docker Compose

From [docker](../docker), use Docker Compose with BuildKit to build and start
both applications, including after source changes:

```sh
docker compose --env-file .env up -d --build
```

Set `DB_HOST`, `DB_NAME`, `DB_USER` and `DB_PASS` in `.env` for a PostgreSQL
server reachable from the backend container. The Compose `db` service is
for SonarQube, which uses `SONAR_DB_USERNAME` and `SONAR_DB_PASS`. Append
`backend frontend` to the command to run only the two applications.
To run both applications **with local request logging**, use the
[combined launcher](#start-and-verify-access) instead. Running the base
command again replaces the backend's logging configuration.

Docker runs `./gradlew build -x test -x jar` from source. It uses `bootJar`,
not the plain JAR or an IntelliJ build. Gradle reuses dependency and compiler
caches; runtime libraries and the custom Java runtime are separate image
layers. The local Compose builds disable provenance attestations so an
unchanged build does not replace a container just because of new metadata.
Run the full build below outside the image so Testcontainers can use Docker.

## Observability

Spring Boot Actuator uses Micrometer to collect JVM, process, and HTTP metrics
locally. Its separate management listener exposes only `health` and `metrics`
on port 8081, without `x-api-version`. These endpoints are not served on the
application port (8080). Compose publishes port 8081 only on host loopback.
Other containers on the same Compose network can still reach it. Keep the
management listener off public networks.

```sh
curl -fsS http://127.0.0.1:8081/actuator/health
curl -fsS http://127.0.0.1:8081/actuator/metrics/jvm.memory.used
```

By default, the backend sends no telemetry. To export metrics and traces,
add `otlp` to the active profiles and point `OTEL_EXPORTER_OTLP_ENDPOINT` at
an OpenTelemetry Collector accepting OTLP over HTTP/protobuf:

```sh
SPRING_PROFILES_ACTIVE=dev,otlp \
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 \
./gradlew bootRun
```

Use the base URL without `/v1/metrics` or `/v1/traces`; Spring Boot appends the
signal paths. The base URL defaults to `http://127.0.0.1:4318`. In Compose,
set `SPRING_PROFILES_ACTIVE=prod,otlp` and use a collector address reachable
from the backend container, such as `http://otel-collector:4318` on a shared
private network. The collector is not part of this Compose stack.

Both signals use `service.name=trip-trove` by default. Metrics are sent every
minute and new traces are sampled at 10% by default. Log export is not enabled.
For Prometheus scraping later, add `micrometer-registry-prometheus` and expose
`prometheus` on the management listener; the Actuator `metrics` endpoint is
diagnostic JSON, not a scrape target. Grafana can query Prometheus for metrics
and Tempo or Zipkin for traces routed through the collector.

### Local request logs

Add `local-logs` to your application profile to enable request IDs and the
separate structured log. For a local backend with a disposable database:

```sh
export SPRING_PROFILES_ACTIVE=dev,local-logs
export TRIPTROVE_LOCAL_LOGS_DIR="$(mktemp -d)"
./gradlew bootRun
```

Copy `X-Request-ID` from the HTTP response and search for that `request_id`.
The backend writes `requests.ndjson` in `TRIPTROVE_LOCAL_LOGS_DIR`; the Docker
default is `/home/nonroot/observability/events`. It rotates at 10 MiB and keeps
three archives. The writer is best effort: if the output is unavailable or
the queue fills, events may be dropped without delaying HTTP requests. The
existing console reports the drops at a limited rate.

The structured file includes only reviewed application log templates and
sanitized request completions. The existing console and text log are not
sanitized by this feature and should not be collected by Alloy. For Docker,
use the local logs Compose overlay and mount the `request-events` volume at
`/home/nonroot/observability`. Remove `local-logs` from the active profiles
and restart the backend to disable the writer and response header.

### Local request debugging with Grafana

The opt-in [Compose overlay](../docker/compose.logs.yml) adds `local-logs` to
the selected backend profile (default `prod`). Spring writes safe NDJSON
to the `request-events` volume. Alloy reads only the active file, read-only,
and ships it to Loki on the internal `logs-private` Docker network. Grafana
queries Loki on that network and serves the dashboards on
`https://127.0.0.1:3000/`. The backend is not on `logs-private`. Loki and
Alloy do not publish ports. This protects the browser connection and limits
network access; it does not encrypt the Docker volumes or protect them from
administrators of the host or Docker daemon.

**On the developer's host:** Use a released Docker Engine (Moby) 28.0.0 or
newer, a current Docker Compose plugin with BuildKit (`docker compose`,
not the legacy `docker-compose`), OpenSSL and curl 7.71+. With Rancher
Desktop, select **Moby (dockerd)** under **Container Engine**, not
**containerd**, and use the local
Rancher Docker context in your host terminal. Check the server version, not
just the client. The daemon must be able to read the checkout and secret paths
through any VM file sharing.

```sh
docker context show
docker version --format '{{.Server.Version}}'
docker compose version
```

**Inside the VS Code dev container:** Use its Docker sidecar for the
[backend build and tests](#build-and-test), not for deploying this overlay or
checking host networking. Do not forward port 3000 through VS Code, a tunnel,
or a reverse proxy. The commands below run on the host. Start with a
disposable application database and synthetic requests; do not use real
application logs until all the access checks have passed.

#### Certificates and secrets

Create a private directory outside the checkout and Docker build contexts.
The host preflight requires OpenSSL and an absolute path readable by Docker.
For example, from a POSIX host shell:

```sh
umask 077
obs="$HOME/.local/share/triptrove/observability"
mkdir -p "$obs"
chmod 700 "$obs"
```

| File in that directory | Content |
| --- | --- |
| `grafana.pem` | PEM certificate chain from an approved local CA, with IP SAN `127.0.0.1` |
| `grafana-key.pem` | Matching PEM private key; never put the CA private key here |
| `admin-password` | Unique password from a password manager, at least 24 random characters |
| `secret-key` | Separate persistent Grafana secret; on first setup, for example, `openssl rand -base64 32 > "$obs/secret-key"` |

Use your approved development CA and make sure the **host browser** trusts
it. If policy permits `mkcert`, the developer can intentionally install its
local CA on the browser host with `mkcert -install`, then issue the leaf
with `mkcert -cert-file "$obs/grafana.pem" -key-file "$obs/grafana-key.pem" 127.0.0.1`.
Do not bypass TLS verification or accept a browser certificate warning.

Start with owner-only files (`0600`) or equivalent restrictive ACLs. Compose
binds file-backed secrets read-only but does not make them readable by a
different UID. Grant only the mapped Grafana image user (UID `472` with the
standard Linux mapping) read access to these four files. On non-remapped
Linux with POSIX ACL support, for example:

```sh
chmod 600 "$obs/grafana.pem" "$obs/grafana-key.pem" "$obs/admin-password" "$obs/secret-key"
setfacl -m u:472:r-- "$obs/grafana.pem" "$obs/grafana-key.pem" "$obs/admin-password" "$obs/secret-key"
```

With a VM or UID remapping, verify the effective access for that engine.
Keep the directory private and never make the secrets world-readable to
work around a mount failure.

**Windows with Rancher Desktop:** Keep both the checkout and secrets on
Windows. Use a private, user-only folder such as
`%LOCALAPPDATA%\TripTrove\observability` and issue the certificate on Windows,
not inside a container. Git for Windows supplies the shell and OpenSSL.
Use forward slashes and the actual drive path in `docker/.env`, for example
`OBS_SECRETS_DIR=C:/Users/your-name/AppData/Local/TripTrove/observability`.
Only the shell preflight converts this path for its file checks. Do not put
`/c/...` or `/mnt/c/...` in the native Windows Compose configuration.

In the ignored `docker/.env`, set `OBS_SECRETS_DIR` to the absolute directory
path and configure `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASS` as in the
[base Compose setup](#docker-compose). The Compose `db` service is not the
application database. Do not put any Grafana secret contents in `.env`, the
Compose files, or shell history. Keep `SPRING_PROFILES_ACTIVE` unset or set it
to the application profile (for example `prod`); the overlay appends
`local-logs`. Do not add the independent `otlp` profile for this private setup.

#### Start and verify access

After the [one-time setup](#certificates-and-secrets), start Rancher Desktop
and make sure the application PostgreSQL server is available. From the
repository root, **one command** starts or updates the backend, frontend,
Loki, Alloy and Grafana. Use it again after a reboot or if the applications
are already running without logging. It reuses `.env`, certificates,
credentials and volumes. It does not start SonarQube or its database.

**Windows PowerShell** (uses Git for Windows, no WSL terminal):

```powershell
.\docker\start-logs.cmd
```

**POSIX shell or Git Bash**:

```sh
sh docker/start-logs.sh
```

The launcher validates the combined configuration and runs the host
preflight before `up --build`. It uses a local Docker socket or Windows
named pipe, not a remote daemon. It checks the published log ports, HTTPS
on the host, Loki from Grafana, backend health and the frontend. Open
[Trip Trove](http://localhost:8085/) and
[Requests](https://127.0.0.1:3000/d/triptrove-requests/requests).
Select **Outcome > All outcomes** to see successful requests.

For individual checks and service commands below, define `logs_compose`
once in a POSIX shell or Git Bash from the repository root:

```sh
cd docker
logs_compose() {
    docker compose --env-file .env -f docker-compose.yml -f compose.logs.yml "$@"
}
logs_compose port grafana 3000
logs_compose ps -a backend frontend grafana loki alloy
```

Keep using the same Docker context and Compose project. Require exactly
`127.0.0.1:3000` from `port`. `logs_compose ps` must show
no Loki or Alloy host publications. Check the running containers' bindings
and network memberships without dumping their environments:

```sh
docker inspect --format '{{.Name}} {{json .HostConfig.PortBindings}} {{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' \
    "$(logs_compose ps -q grafana)" "$(logs_compose ps -q loki)" \
    "$(logs_compose ps -q alloy)" "$(logs_compose ps -q backend)"
```

Loki and Alloy should be only on the project's internal `logs-private`
bridge, Grafana on `logs-private` and `logs-ui`, and the backend on neither.
No log port should be published on `0.0.0.0`, `[::]`, or a LAN address.
Existing application ports are separate from the log stack.

1. On the host, open `https://127.0.0.1:3000/` in a signed-out browser.
   There must be no TLS warning, and plain HTTP must not serve the UI.
   Without a session, both `/api/dashboards/uid/triptrove-requests` and
   `/api/datasources/proxy/uid/triptrove-loki/loki/api/v1/labels` on the HTTPS
   origin must deny access, not return data.
2. While Grafana works on the host, use a **second device on the same LAN**.
   Try `http://<host-lan-ipv4>:3000/` and `https://<host-lan-ipv4>:3000/`.
   If the host has a LAN IPv6 address, repeat with
   `http://[<host-lan-ipv6>]:3000/` and `https://[<host-lan-ipv6>]:3000/`.
   Each connection must be refused or time out. A login page, redirect,
   certificate warning, or any HTTP response is a failure.
3. If any access check fails, run `logs_compose stop grafana alloy loki`.
   Check for VM port publishing or IDE forwarding and resolve the exposure
   before restarting. Do not use real logs until the checks pass on the
   actual host.

Sign in as `localadmin` with `admin-password`. Change an existing password
from the Grafana account settings; editing the bootstrap file does not reset
a login in `grafana-data`. Keep `secret-key` separate and stable across
restarts. When renewing the certificate, update both PEM files, preserve
permissions, rerun preflight, and use
`logs_compose up -d --no-deps --force-recreate grafana` to remount them.
Recheck HTTPS trust with the host browser after renewal.

#### Find a request

Send a synthetic request and read the `X-Request-ID` response header:

```sh
curl --noproxy '*' -sS -D - -o /dev/null -H 'x-api-version: 1' http://127.0.0.1:8080/trips
```

In Grafana, open **Dashboards > Trip Trove > Requests**. It starts with
unexpected failures from the last hour and refreshes every five seconds.
Choose **All outcomes** to see a success, **Review required** for expected
reviews, or filter by method, route template (such as `/trips/{id}`), or
status. Click the row's request ID to open **Request details**. To look up
an ID manually, copy `X-Request-ID` from DevTools **Network > Headers >
Response Headers**, then paste it into the **Request ID** field on the
details dashboard. Both paths should show the same chronological timeline.
Expand an event to see exception types and sanitized stack frames. The ID
appears in the dashboard URL; paste only the UUID, never headers, URLs or
private values. No result can also mean ingestion is delayed or outside the
selected time range; it does not prove a request never arrived.

In **Explore**, select **Loki**. Find unexpected failures:

```logql
{service_name="triptrove-backend",environment="local"}
  | json | __error__="" | event="request_complete" | outcome="server_error"
```

Find every event for one request (replace the example UUID):

```logql
{service_name="triptrove-backend",environment="local"}
  | json request_id="request_id" | __error__=""
  | request_id="0f51c31a-1735-45bc-bb8a-a39687db198a"
```

The Requests chart counts only `request_complete` events with
`outcome="server_error"` in each rolling five-minute window, not exceptions
or all rows in the selected time range.

#### Windows: Rancher Desktop and Firefox

**Connection reset or timeout.** Rancher Desktop can forward port 3000 to
Grafana's isolated `logs-private` address instead of `logs-ui`. Run
`.\docker\start-logs.cmd` again with `rdctl` on PATH. If Grafana is healthy
inside Docker but the host connection fails, the launcher retries once:
it restarts only Grafana on `logs-ui`, reconnects it to the project's
private network, then checks HTTPS and Loki again. Keep the loopback
binding and isolation. Repeat the host and LAN checks after network changes.

**Firefox `SEC_ERROR_UNKNOWN_ISSUER`.** This is a separate trust issue.
For a certificate issued by your approved local `mkcert` CA, verify the
live server with Git for Windows OpenSSL in PowerShell:

```powershell
$ca = Join-Path (mkcert -CAROOT) 'rootCA.pem'
$ssl = @("$env:ProgramFiles\Git\usr\bin\openssl.exe", "$env:ProgramFiles\Git\mingw64\bin\openssl.exe") |
    Where-Object { Test-Path $_ } | Select-Object -First 1
'' | & $ssl s_client -brief -connect 127.0.0.1:3000 -verify_ip 127.0.0.1 -verify_return_error -CAfile $ca
```

Require `Verification: OK`. Restart Firefox. If necessary and permitted,
use **Settings > Privacy & Security > Certificates > View Certificates >
Authorities > Import** to import only the public `rootCA.pem` at `$ca`.
Trusting that CA for websites applies to all sites it signs, not just
Grafana. Never import a private key or accept a certificate exception.

**Explore finds the ID but Requests shows No data.** Choose **All outcomes**
after reloading the page. If the table is still empty, check the query in
**Inspect > Query**. The dashboard filters need quoted LogQL strings, for
example `outcome=~${outcome:doublequote}` and
`request_id=${request_id:doublequote}`. In Grafana 13.4.1, `:json` leaves
single text values unquoted.

The file provider polls every 15 seconds because Windows bind mounts can
miss file notifications. After changing a dashboard, wait for a poll and
reload the page. If both files in `/etc/grafana/dashboards` are correct but
`/api/dashboards/uid/triptrove-requests` still shows the old query, reload
dashboard provisioning without restarting Grafana. From PowerShell, for
the default Compose project, run:

```powershell
docker exec -it docker-grafana-1 curl -q --noproxy '*' --cacert /run/secrets/grafana.pem --user localadmin --max-time 30 -sS -X POST -w '\nHTTP %{http_code}\n' https://127.0.0.1:3000/api/admin/provisioning/dashboards/reload
```

Authenticate at the local prompt, not on the command line. Expect
`Dashboards config reloaded` and HTTP 200, then reload the dashboard.

#### Stop, troubleshoot, or clear history

To stop all five services without deleting any data, from PowerShell at
the repository root:

```powershell
docker compose --env-file docker/.env -f docker/docker-compose.yml -f docker/compose.logs.yml stop backend frontend grafana alloy loki
```

Run `logs_compose stop grafana alloy loki` to stop viewing and collection
but leave the backend writing its bounded file. To turn off request IDs and
structured file writing as well, remove `local-logs` from any profile
overrides and recreate the backend with the base file:

```sh
docker compose --env-file .env -f docker-compose.yml up -d --no-deps --force-recreate backend
```

If preflight reports a shell syntax error, check
`git ls-files --eol observability/check-host.sh`: POSIX shells need LF, not
CRLF. If it reports missing files or Grafana exits, verify the path,
permissions for UID `472`, SAN, expiration and key/certificate match.
If `GET /trips` succeeds without `X-Request-ID`, check that the backend
itself was started with both Compose files. Starting only the three log
services does not add `local-logs` or mount `request-events` on an existing
backend. Run `logs_compose up -d --build --no-deps backend` and send a new
request; earlier requests cannot be recovered from the structured log.
If the header is present but no results appear, choose the correct time range
and outcome, check that the backend can write the events volume, and check
Alloy/Loki startup and delivery. Do not mount or ingest the original text
logs or print real log content to troubleshoot.

Loki is configured for 72-hour retention with asynchronous deletion, not a
disk quota. Monitor the `loki-data` volume. The source has a separate 10 MiB
rotation limit and three archives; Alloy tails only the active file. Queue
saturation, a full disk, an unwritable volume, rotation while the collector
is offline, or a long Loki outage can lose events. Persisted Alloy positions
are not a delivery guarantee.

To clear **only observability history**, first disable local logging as
above. Verify the Compose project, then remove only its stopped log service
containers with `logs_compose rm grafana alloy loki` (without `-v`). Use
`docker volume ls --filter "label=com.docker.compose.project=YOUR_PROJECT"`
to identify its `request-events`, `loki-data`, and `alloy-data` volumes.
Manually remove only those three exact volume names with `docker volume rm`
if you intend to erase their contents. Keeping the source while resetting
positions can reimport its active file. Keep `grafana-data` to preserve the
login. Never use `down -v` or volume pruning to clear log history; do not
remove the application or database volumes.

## Build and Test

When upgrading an existing checkout, run `./gradlew clean` once so old
classpath resources such as `log4j2.xml` do not override their replacements.

Run the same backend validation used by CI:

```sh
./gradlew build --console=plain
```

CI sets `TRIPTROVE_CONSOLE_LOG_LEVEL=WARN` for the Gradle build, keeping
warnings and errors in test console output without changing local or file logging.

Gradle imports Spring Boot's dependency platform for the application and
annotation processors. The build opts into Jackson 3.3, supported by Spring
Framework 7.1, rather than Boot's default Jackson 3.1. Use the injected
`JsonMapper` for HTTP test payloads. Hibernate's `jackson3` format mapper
preserves the stored JSONB date representation independently of the HTTP date
format.

The `test` profile overrides the application defaults and uses PostgreSQL 17
via Testcontainers. `ApiContractTest` uses `RestTestClient` against a real
server on a random port. Use synchronous `MockMvc` for SQL budgets so the
request and the thread-local statement counter stay on the same thread.

To regenerate the OpenAPI document, point the `dev` profile at a disposable
database and run `./gradlew generateOpenApiDocs` with port 8080 free. The task
starts the application (including Liquibase), writes `build/openapi/api-docs.json` and
stops it. Keep the [client contract](../client-app/openapi-doc/api-docs.json)
in sync and run `yarn openapi-ts` in `client-app` after contract changes.

### Automatic trip-facts cutover

Rehearse on an isolated PostgreSQL 17 copy. The itinerary migration chain
requires PostgreSQL 15 or newer (`NULLS NOT DISTINCT` in `0030`). Before
a live upgrade, take a restorable backup and pause **all** trip writers,
including the old app, jobs and direct database writers. Keep writes paused
until the new backend and matching client have both been verified.

Start the backend with Liquibase enabled. **No CSV or manual setup is
needed for the approved values.** The [preparation changeset](src/main/resources/db/changelog/changes/0036-prepare-approved-trip-facts.sql)
runs before the unchanged [switch](src/main/resources/db/changelog/changes/0036-switch-reviewed-trip-facts.sql).
It matches each current fact and each host and grouped attraction's baseline
independently against 34 exact working-hours spellings, 19 duration
spellings and the two explicit nulls. `0m` is a brief stop, not absence.
It never guesses units or edits notes. Preparation skips empty databases,
databases already through the switch and any existing explicit review.

An unknown spelling or missing fact key stops preparation without saving
a review or changing trip data. The error identifies the field and record:
`CURRENT` uses the trip attraction ID, `HOST` the itinerary entry ID and
`MEMBER` the grouped attraction ID. Use the explicit review below for
unrecognized values. Do not disable Liquibase or mark the switch as run.

Preparation commits the review table separately. The switch rechecks it
under exclusive locks and removes it on success. If the switch has not
finished, keep writes paused and check `databasechangelog` for the ID
`0036-prepare-approved-trip-facts`:

- **Not recorded:** If an operator-supplied review was withdrawn, the next
  startup can prepare the approved mappings automatically.
- **Recorded:** Preparation will not run again. Keep `trip_fact_cutover_review`
  in place and restart to reuse it. If the table is missing or stale, stage
  a complete, freshly reviewed inventory below. Do not edit Liquibase history.

#### Explicit review for exceptions

1. Export only the review inventory query from the paused database after
   `0035-retain-moved-itinerary-days` and before `0036-switch-reviewed-trip-facts`,
   even if preparation has already run. From this directory, with the
   intended database connection configured:

   ```sh
   sed -n '/^-- BEGIN REVIEW INVENTORY[[:space:]]*$/,/^-- END REVIEW INVENTORY[[:space:]]*$/p' \
       src/main/resources/db/changelog/changes/0036-switch-reviewed-trip-facts.sql |
       PGTZ=UTC PGOPTIONS='-c default_transaction_read_only=on' \
       psql -X -v ON_ERROR_STOP=1 --csv > review.csv
   ```

   Save the output privately. It contains original facts, notes, affected
   entries and separate `HOST` and `MEMBER` baselines.
   `included_in_last_check` distinguishes the last check from the
   scheduling baseline. Do not edit `scope`, `item_id` or `reviewed_source`.
2. Fill in `decision` only after the traveller reviews the originals,
   their proposed meanings and the affected uses. A previously approved
   translation may be reused for identical meanings in the same context.
   Both approval flags and both typed facts are required, even for an
   explicit `null` (agreed absence). Never infer a historical value from
   the current one. For example:

   ```json
   {"workingHoursApproved":true,"workingHours":null,"visitDurationApproved":true,"visitDuration":{"minMinutes":45,"maxMinutes":60}}
   ```

   An optional `"noteAppend":{"approved":true,"text":"Use the east door"}`
   is only for a separately approved addition to a `CURRENT` row. It
   appends to the existing note; historical-only wording is retained in
   an independently reviewed baseline when its typed value is absent.
3. In the application's database schema, stage the approved CSV in a
   table restricted to the deployment operator and owned by the account
   running Liquibase:

   ```sql
   CREATE TABLE trip_fact_cutover_review (
       scope text NOT NULL CHECK (scope IN ('CURRENT', 'HOST', 'MEMBER')),
       item_id bigint NOT NULL,
       reviewed_source jsonb NOT NULL,
       decision jsonb NOT NULL,
       PRIMARY KEY (scope, item_id)
   );
   ```

   For example, use psql's `\copy trip_fact_cutover_review FROM 'approved.csv' CSV HEADER`.
   If a review table already exists, replace its contents in a single
   transaction instead of creating it again. A staged review must cover the
   full inventory; automatic translations never fill gaps or override it.
   Do not commit the CSV, approvals or data dumps.
4. Start the new backend against the reviewed database with Liquibase
   enabled. The changeset takes exclusive locks without waiting, matches
   the entire inventory and validates the approved targets before modifying
   any trip data. A failure rolls back the changeset and leaves the review
   table available for investigation. Keep writes paused; investigate or
   re-export and obtain new approval rather than bypassing a failed check.
   On success, the old columns and staging table are removed, and subsequent
   startups do not rerun the conversion. Verify the served API and client
   before restoring access. If the deployment must be reversed, restore the
   database backup together with the old backend and client before resuming
   writes; the cutover cannot reconstruct the dropped text columns.

## Trip Planning Writes

MVP assumes one user editing a trip in one browser tab. Concurrent editing
across users or tabs is unsupported.

Board and trip-date writes use ordinary request bodies and return `204`.
There is no shared planning revision or idempotency metadata. Normal validation
and database transactions still apply, including existing name/membership
conflicts.

For a date edit, `GET /trips/{id}/range/impact?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD`
returns the saved range, how its populated days map, and blockers without
saving. Use the `SHIFT` or `KEEP_DATES` intent only when the ranges differ in
length and neither contains the other. A same-length change shifts the
itinerary by calendar days. A shift retains the day and entry identities,
notes, groups, transfers, lengths, and locks. Saved local starts are
proposals on the new dates: only necessary unlocked starts are pushed, and
any nonexistent clock or invalid resulting interval blocks the shift.

The impact lists the offsets of any repeated starts. Submit the IDs whose
first or second occurrence was chosen as `firstOccurrences` or
`secondOccurrences`, respectively, and review the recalculated impact.
For shifts and mixed changes, send that impact's `confirmation` with the
dates and choices in `PUT /trips/{id}/range`. This is a digest of the date
mapping, not a planning revision or replay identifier. The server recalculates
and validates the mapping in the same transaction that applies it.

Extending or shortening in place preserves the exact dates and timing of
retained content. Neither mode can remove a day note, entry, or occupied
time. An interval ending exactly at the next day's boundary does not occupy
that day. Any effective change invalidates a prior manual check; submitting
unchanged dates does not. After an unconfirmed date save, inspect the saved
range with `GET /trips/{id}` before requesting the range impact again.

After a timeout or lost response, reload and inspect the saved planning before
deliberately submitting another write. There is no automatic replay or
exactly-once retry guarantee.

See [the single-editor decision](../docs/adr/0001-trip-planning-actions.md).

Every trip has one itinerary, with a saved day for each date in its inclusive
range. `GET /trips/{id}/itinerary` returns those days in date order and the
unscheduled attractions. They keep board column, place and card order, and
leave out Excluded or permanently closed attractions. Both are read
in one SELECT without loading trip, day or attraction entities. When the
board is already open, the itinerary keeps its visible place order while
refreshing the attractions and their order within each place.

Each day includes statistics derived in the same read. Complete elapsed entry
time belongs to the entry's local start day. A continuation is not counted
again, but still takes up time when calculating free gaps. Sightseeing uses the
union of attraction intervals; the host determines the category of a group's
shared time, while members still count separately in the attraction or meal
details. Walking, rides and free time use the main path. The time split compares
these totals; it is not a 24-hour budget.

Transfer distance is optional, non-negative and recorded in kilometres to
metre precision. Unmeasured walking transfers contribute a display-only
estimate at 4.5 km/h; an explicitly entered zero is retained as zero.

`PUT /trips/{id}/attractions/{attractionId}/visit-time` replaces only that
trip attraction's visit duration. The required `visitDuration` field takes
`{"minMinutes":45,"maxMinutes":60}` (inclusive, nonnegative integers) or
explicit `null` to remove it. Equal bounds represent one length, including
zero for a brief stop. The write returns `204` without reading the itinerary.
Board, host, grouped and unscheduled reads omit `visitDuration` when absent.
Replacing or removing the estimate does not change saved starts, planned
lengths or grouped contributions.

When the estimate is missing, `POST /trips/{tripId}/itinerary/attractions`
and the grouped-attraction POST accept the same `visitDuration` object as
a correction. Omit the field when not correcting; neither POST accepts
`null` or text. The client interprets inputs such as `1h 30m` before sending
the bounds. The server saves the correction only if the action succeeds.

For `VISIT_DURATION` change notices, `baselineVisitDuration` and
`currentVisitDuration` carry the same minute bounds when recorded. An
out-of-range planned length or grouped contribution returns `400` with
`visitDuration` alongside `errorCode` and `errorMessage`. The client formats
the bounds for both notices and errors; it never parses the message.

Each attraction entry and unscheduled card carries its trip-owned working
hours and trip note when recorded. Each attraction entry,
grouped attraction and unscheduled card also carries `infoFrom`, the
catalogue's "Where information comes from", read in the same SELECT. The
attraction facts
dialog reads current catalogue data from `GET /attractions/{id}` on demand
(one additional SELECT), keeping the catalogue tip separate from the trip
note and the entry's planned length separate from the visit duration.

Liquibase creates the itinerary tables and backfills existing trips in one
transaction. The backfill only initializes trips that have no itinerary. If it
reports invalid saved dates, the entire migration is rolled back; correct the
source trip dates before restarting. The migration does not guess replacements
or reset any existing itinerary.

`POST /trips/{id}/itinerary/check` records the user's manual assessment of the
whole itinerary, including an empty one. Send `{"checkContext":"..."}` with the
value from the displayed itinerary. If that context is stale, the
server returns `409` without acknowledging changes. Reload and review the
itinerary before confirming again. A successful check saves the check time
and renews all entry and source-change baselines in one transaction. It returns
`204` with an itinerary `Location`. After an unconfirmed reply, use GET to
inspect the saved check and any later notices; do not replay the earlier request.

After the first check, a day whose plans were moved, swapped, or shifted
with the trip's dates has a `move` in the itinerary response. It supplies
the source date, any dates its contents left, and clock or stay changes
that still match the saved plans. A move back to its source date, removing
its plans, or the next successful itinerary check clears the notice. The
same GET still uses one SELECT. The client shows saved working hours and
entered travel for the new weekday without treating them as warnings.

GET supplies the check state and notices grouped by entry. Watched trip and
catalogue values are compared with their values when scheduled or at the last
check. Field-specific versions preserve changes that were restored between
reads. Existing entries start tracking from the values present at migration;
no earlier source history is inferred. Source notices can appear before the
first check without changing the **Not yet checked** state. Manual addition,
move, clock, length, start-lock and transfer notices appear only after a
check. Removing an entry ends source tracking; after a check its removal
keeps the label and last day but no entry link.

Each saved entry also includes a `warnings` array, separate from change
notices. Permanent closure keeps existing entries editable and movable, but
prevents new entries for the attraction and excludes it from unscheduled
attractions. Reopening it never restores removed entries. An out-of-range
planned length, or a missing or invalid source visit duration, warns without
changing saved timing. `MISSING_TRANSFER` belongs to the gap after an entry,
not to the last entry of a day. These conditions are derived by the same
one-SELECT itinerary read. A manual check can accept them without fixing them: warnings
remain visible, and correcting a condition is a new change to check.

`PUT /trips/{tripId}/itinerary/entries/{entryId}/start` takes
`{"startTime":"04:00"}`. An earlier start can reposition the entire entry
on the same day and path without pushing neighbours. The clock is local to
the new position, not necessarily the entry's old zone. If the response is
`409` with `transfersToRemove`, confirm by repeating the PUT with the same
`startTime` and the listed `transfer` objects in `transfersToRemove`. A
zone-changing journey uses the zone review instead. After `204`, GET the
itinerary to read the saved order and clocks.

`PUT /trips/{tripId}/itinerary/entries/{entryId}/fixed-start` takes
`{"fixedStart":true}` to lock or `{"fixedStart":false}` to unlock a start.
It returns `204` with the itinerary `Location` and does not change the
interval. A fixed start blocks automatic propagation but can still be
edited deliberately without losing its lock.

An attraction has one planning note per trip, edited in Edit mode via
`PUT /trips/{id}/attractions/{attractionId}/note`. The itinerary shows this
same `tripNote` before and after scheduling or moving the attraction.
There is no separate note for its position or date.

Use `PUT /trips/{id}/itinerary/days/{date}/note` to replace a day's untimed
reminder. It takes `{"note":"..."}` (up to 2,000 characters of plain multiline
text); an empty string clears it. It returns `204` with an itinerary `Location`.
GET omits an absent day note. Moving an attraction does not move the day note.
A date change cannot drop a day that still has a note.

Day notes count as itinerary content, but they are reminders outside the
manual check. Adding, editing or clearing one does not invalidate the check
context or create a change notice.
The itinerary and trip overview (`hasItineraryEntries`, `hasItineraryDayNotes`)
still use one SELECT each.

The client previews removing a day's plans from its loaded itinerary: which
attractions go back to Unscheduled, which items, notes and disconnected
transfers are deleted, and which stay endpoints remain. An alternative ends
only if its last entries are removed.

Confirm with `DELETE /trips/{id}/itinerary/days/{date}/contents` and the
displayed day note, entries (with their names, notes and grouped attraction
IDs), kept stay endpoint IDs, transfers to remove and ending alternatives.
Use the `boundaryRemovalApproval` from each ending alternative when present.
The server verifies the approved effects atomically. On a stale confirmation
it saves nothing; reload the itinerary to review the current plans.
If removing a journey changes the inherited zone, the same request returns
the resulting timing changes or asks for a repeated-clock choice before
saving. Send those choices and the resulting approval in
`x-itinerary-zone-review`. If remaining local clocks cannot be kept,
removal is blocked.

The day stays in the trip. Attraction trip notes, board membership and stay
nights are untouched. Removing entries marks a checked itinerary as changed;
removing only its day note does not. On `204`, reload the itinerary. On an
unconfirmed response, reload and inspect before deliberately trying again.
The trip date dialog still cannot drop a day with content.

`POST /trips/{id}/itinerary/items` adds a typed item. For `MEAL` or `OTHER`,
supply its `date`, `kind`, and `item` fields (`name`, positive whole `plannedMinutes`,
optional `fixedStart` and a multiline `note` of at most 512 characters).
Send `afterEntryId` to start at that day's saved entry's end. On an empty
day send `startTime` instead, and `timeZone` if the itinerary has none.
An insertion can push later unlocked entries. If it disconnects an
entered transfer, confirm the listed transfer(s) by resubmitting with
`transfersToRemoveAtInsertionPoint`. A meal that does not fit is rejected
with `maximumPlannedMinutes`; zero means no positive length fits. The
server never shortens a meal automatically.

`PUT /trips/{id}/itinerary/entries/{entryId}/item` replaces the same item
fields without changing its kind. For `TRANSPORT`, the POST instead takes
`transport`: `route` (`mode`, `origin`, `destination`, optional `destinationZone`), optional `fixedStart`
and entry `note`, and exactly one of positive whole `plannedMinutes` or
`arrival` (`endDate`, `endTime`). Edit those fields with
`PUT /trips/{id}/itinerary/entries/{entryId}/transport`. The server resolves
an explicit arrival in the destination zone, or the departure zone if none
was chosen, to derive elapsed minutes. A change to the destination zone
alone sends the existing `plannedMinutes`, not the old arrival clock.
A journey stays on its departure date and blocks overlaps through its
arrival, even when it arrives on an earlier local date. Entering a
departure does not itself lock it. The trip editor explicitly requests a
fixed start for new trains, flights and boats; editing a route keeps its
saved lock.

### Stays

`POST /trips/{id}/itinerary/stays` adds a stay and both linked entries.
The `stay` fields are its name, arrival date, a positive JSON integer `nights`
and optional `checkInFrom`, `checkOutBy` and shared note. Decimal notation
such as `1.0` or `1.5` is rejected. Insert check-in before
`beforeEntryId` or at the end of the arrival day. Check-out starts at the
beginning of its day. The server requests both actual clocks together if
neither position supplies one. The accommodation's earliest check-in and
latest check-out times never set or lock an entry's start. The initial
length of each entry is 15 minutes.

Both `CHECK_IN` and `CHECK_OUT` expose the same `stay` details, identified by
`stayId`, in `GET /trips/{id}/itinerary`. An entry's own note, interval and
lock remain independent. Stay nights are the calendar dates from check-in
up to, but not including, check-out. Both endpoints must fit the trip
and inherit the same named zone; nights cannot overlap another stay.

`PUT /trips/{id}/itinerary/stays/{stayId}` replaces the stay fields and both
entry notes. Changing its dates keeps the existing entry identities, lengths
and locks. On populated new dates the default positions are end of day for
check-in and beginning for check-out; supply `checkInPosition` or
`checkOutPosition` to select another position. A fixed start keeps its clock
and determines its position. An unlocked entry on an empty destination keeps
its local clock. The ordinary entry position route only reorders an endpoint
within its own date.

Deleting either entry removes the stay and both entries, including their
notes and any disconnected transfers. The server returns a `stayPreview`
before this removal, a date edit, or an insertion that breaks transfers.
To accept the preview, repeat the same action with its `approval` in
`x-itinerary-zone-review`. A changed proposal must be reviewed again.
Successful mutations return `204`. If a response is lost, inspect the saved
itinerary before retrying instead of sending a second creation automatically.

Trip date shortening cannot drop either endpoint, so it cannot cut the
nights between them. The whole-trip shift maps both endpoints by the same
calendar offset, keeping the nights intact.

### Alternative paths

Submitting an overlapping main-path start for an **If passing by** attraction
proposes a new alternative, both when adding the attraction and when editing
its saved start. The `409` response contains `alternativePreview` with the
requested interval and any transfers to remove. To confirm, resubmit the same
request with `x-itinerary-zone-review: create-alternative`. The alternative
and its transfer removals are saved atomically. Other overlaps use the
ordinary timing rules.

`GET /trips/{id}/itinerary` returns entries under their own local start dates:
main-path entries first, then entries in visit order within each alternative.
An entry on an alternative has its
`alternativeId`; the attraction that created that path also has
`alternativeOriginator: true` while it remains there. Individual moves can
target an existing `alternativeId` even on a date with no entries on that
path. On such dates the saved local clock is the proposal; preceding
overnight occupancy can push an unlocked start without changing its date.
Moving an unlocked entry or extracting a grouped attraction before the
date's first entry uses the preceding entry's arrival (including any retained
transfer) if it falls on that date.
Omit `alternativeId` for the main path. A nonempty alternative stays
independent after its originator leaves.

Only If passing by attractions (including grouped members) and typed items
can join an alternative. Changing an alternative member's importance is
blocked until it returns to the main path. Internal transfers are owned by
consecutive entries on the same path. These neighbours can be on different
dates for an alternative; main-path transfers still require the same date.

The optional `alternatives` collection in the same one-SELECT itinerary
response gives each path's `periodStart`, `periodEnd`, `split` and
`reunionEntryId`. An absent split or reunion means that end is open. The
period includes internal gaps and entered boundary travel; distinct periods
cannot overlap, including across dates. Changes to one path do not push
entries on another. An alternative must stay in one named zone and cannot
bypass a zone-changing journey, even one with matching UTC offsets. For a
zone-changing transfer to be shared before the split, the alternative must
begin after the transfer's destination entry starts, not just after arrival.

Use `PUT` or `DELETE /trips/{id}/itinerary/alternatives/{alternativeId}/transfers/{direction}`,
where `direction` is `INCOMING` or `OUTGOING`, to set or remove a boundary
transfer. A replacement records mode, whole elapsed minutes (including zero),
optional distance in kilometres, and a note. The transfer stays with the
alternative as its first, last or connecting entries change. A date change
cannot strand its occupied travel.

To add a typed item before an alternative's first entry, send `beforeEntryId`
instead of `afterEntryId` with the planned length in minutes. The new item
ends at that entry's start and does not move its clock.
To insert after a preceding alternative entry on an earlier date, supply its
`afterEntryId` and the desired `date`. If that entry does not end on the
selected date, also supply an explicit `startTime`.

Moving or removing the final member discloses any lost boundary transfers.
Submit the current `boundaryRemoval.approval` as `boundaryApproval`, along
with any ordinary transfer removals. The itinerary also includes the
approval for disclosures assembled from the saved path, such as board
removals. A linked stay change discloses boundary losses in its existing
stay preview. Whole-itinerary date shifts retain alternatives and their
transfers, and derive split and reunion from the resulting timing.

### Journey time zones

Only a positive bus, train, car, boat or flight may set `destinationZone`
on a route. A transfer can set it if at least one step meets the same rule.
An explicit choice, even one equal to the departure zone, applies from
arrival until another choice. It does not
reset on an empty day. GET exposes the effective departure zone and the
arrival clock in the explicitly chosen zone. There are no independent
attraction or day zones. If two positions match a local clock across a
date-line journey, the API supplies those positions and their offsets.

`PUT /trips/{id}/itinerary/time-zone` corrects the initial zone. With saved
entries, an initial zone correction or a change that sets, moves or removes
a journey zone returns `409` with `zonePreview` before any write. The
preview shows old and proposed timings and affected transfers. It keeps
saved local starts as proposals and preserves elapsed lengths and locks,
pushing only unlocked starts that must move to keep the route valid.
After confirmation, submit the same request with
`x-itinerary-zone-review: <zonePreview.approval>`. If the result changed,
the server sends a new preview instead of saving. A blocked proposal
returns `400` with the reason and any timings that could be mapped; it
has no approval to submit.
If the response supplies `zoneStartChoices`, include each chosen offset as
`;entryId=offset` in the header (`0` for a new entry). For an attraction
addition, the same position can also be selected with `startOffset`.
Successful confirmation returns `204`; cancel by not submitting.
Changing only the initial zone on an empty itinerary does not invalidate
its manual check.

Typed items use the ordinary entry
clock, lock, position, transfer and removal operations. They have no
attraction ID or source data and cannot join a group. A meal can host
Food and Drink attractions; other typed items cannot host a group. Item
writes are atomic and return `204` with the itinerary `Location`. The
one-SELECT GET returns typed items with `kind` and their own `note`, in
the same day and path order as attraction entries. Adding, editing and
removing a typed item affects the manual check just like other entry
changes.

For board removal or a move to Excluded Attractions, preview the scheduled
entry, its affected dates and its incoming and outgoing transfers using
`GET /trips/{id}/itinerary`. After the user reviews it, send the `entryId`
and the previewed `transfersToRemove` (if any) as the optional JSON body of
`DELETE /trips/{id}/attractions/{attractionId}`, or as `itineraryRemoval` on
the board move or group update. An attraction has at most one entry, so the
request removes that entry wherever it is, even if it moved after the
preview, provided the disconnected transfers still match. A missing or
changed `itineraryRemoval` returns `409` with no changes; load the itinerary
and review the current consequences before submitting again. For unscheduled
attractions, omit `itineraryRemoval`. Each request applies the board and
itinerary effects in one transaction and returns `204`. If the removal
disconnects a zone-changing transfer, review the affected timings before
confirming; otherwise other entries' timings are unchanged. After a check,
the removal notice shows whether the attraction was excluded or removed
from the trip. Moving it back from Excluded never recreates the entry.

`PUT /trips/{tripId}/itinerary/entries/{entryId}/position` takes the destination
`date` and, optionally, `beforeEntryId`. Omit the latter to move to the end
of the day. If two occurrences of the saved clock fit that position, no
change is saved. The `400` response supplies `moveStartChoices.offsets`; retry with the chosen
`startOffset`. The server preserves identity, planned length and the lock,
resolves the destination time, and pushes following unlocked entries only as
needed. Moving to the current position leaves the interval unchanged.
`DELETE /trips/{tripId}/itinerary/entries/{entryId}` removes the entry without
removing its attraction from the trip or moving any remaining start earlier.
Both operations are atomic; on success they return `204` with the itinerary
`Location` for GET. A move's propagated starts are grouped under that move
in the check summary.

### Transfers between entries

`PUT /trips/{tripId}/itinerary/transfers/{fromEntryId}/{toEntryId}` replaces the
transfer between ordered neighbours. Main-path neighbours must be on the
same day; neighbours on an alternative path may span dates. Send a non-empty
`steps` array in travel order. Each transfer step has a `mode` (`WALKING`,
`METRO`, `BUS`, `TRAM`, `TRAIN`, `CAR`, `BOAT` or `FLIGHT`), nonnegative whole
`minutes` and optional `distanceKm` to metre precision. The optional `note`
(up to 512 characters) and `destinationZone` apply to the whole transfer.
Alternative boundary transfers still use a single mode.

Steps are stored as ordered rows in `itinerary_transfer_step`, keyed by
departure entry and consecutive position starting at 1. The transfer's
destination, zone and note stay on the departure entry. Liquibase moves each
saved transfer's mode, minutes and distance directly into its first step,
then removes those three entry columns. Reads join the rows in the same
SQL statement and assemble the steps by position. The HTTP contract is
unchanged.

`DELETE` on the same route clears the transfer and does not pull any start
earlier. Both writes return `204` with the itinerary `Location`. GET includes
`outgoingTransfer` with the ordered steps on the departure entry only when
entered. An absent transfer adds no time; zero minutes is a recorded value,
not missing data.

Timing propagation leaves each following start in place until the preceding
end plus the sum of its transfer steps needs more time. A conflict with a
fixed start or itinerary bounds rejects the whole edit, not the transfer in
isolation. There is no 24-hour cap.

An insertion, move or removal that disconnects transfers returns `409`
with `transfersToRemove` and writes nothing. After the user reviews them,
repeat the same action with the listed `transfer` objects in its confirmation
field (`transfersToRemove` unless otherwise noted). This removes exactly those transfers with the rest of
the action; none is reused for a different pair. A pool addition still uses the submitted clock and
does not retime saved entries.

### Grouped attractions on one entry

`POST /trips/{tripId}/itinerary/entries/{hostEntryId}/grouped-attractions` joins a
trip attraction (`attractionId`) to the host entry (`hostEntryId`).
Only `FOOD` and `DRINK` may join a `MEAL`. When either joins a `MEAL`,
`EATERY` or `BEVERAGE_SPOT`, omit `visitDuration`: the member shares the
entry's interval, contributes zero minutes and does not produce duration
warnings. The ordinary source-entry review still applies if the dish or
drink was already scheduled. These members can be reordered, moved between
such entries or returned to Unscheduled. Return a member to Unscheduled
before giving it separate time. A meal member must also leave the meal
before its catalogue category can change to something other than Food or Drink.

For all other attraction groupings, an eligible unscheduled attraction
contributes its trip visit duration's upper bound, including an
explicit zero for a brief stop. Supply `visitDuration` only when correcting a
missing estimate for an unscheduled member.

If the attraction already has its own itinerary entry, send that entry's ID
as `sourceEntryId`. In `transfersToRemoveWithSourceEntry`, confirm only
the transfers to and from that source entry. Omit
both fields for an unscheduled attraction. The source entry's separate
timing and lock are removed. It contributes its saved planned length unless
it shares the host's time, and keeps its trip note and watched-source
baseline. A permanently closed standalone entry may move this way and keeps
its closure warning.
An attraction cannot be scheduled twice, and groups cannot be nested.

The host keeps its start and lock. Its total planned length includes all
contributions; a length or end edit changes only the host portion. Following
unlocked starts move only if needed. Timing conflicts reject the whole join.
Success returns `204` with the itinerary `Location`. GET returns members in
saved order under their host, includes their current facts and contributions,
and excludes them from the unscheduled attractions. Their changes are
reviewed under the host; a manual check renews their source baselines.

Under `/trips/{tripId}/itinerary/entries/{hostEntryId}/grouped-attractions`:

- `PUT /order` replaces the order with `attractionIds`, listing every current
  member exactly once. Reordering does not change any clocks or contributions.
- `PUT /{attractionId}/duration-contribution` takes
  `{"contributionMinutes":2}` as an absolute replacement, not an increment.
  Use nonnegative whole minutes within the member's current valid visit
  duration; zero is allowed only when its source range includes zero.
  The host total changes by the new contribution minus the saved contribution,
  preserving its own allocation, start and lock, the other members and their
  order. Growth consumes gaps before pushing following unlocked entries,
  including retained transfers; shortening never pulls them earlier.
  Conflicts reject the whole edit. The member keeps its identity, trip note
  and watched-source baseline; neither its source duration nor a pending
  source-change notice is overwritten or acknowledged. An unchanged value
  creates no new notice. Success returns `204` with the itinerary `Location`
  for the existing GET.
- `POST /{attractionId}/move-to-entry/{destinationEntryId}` moves the member
  to the destination entry without a request body. The member keeps its
  contribution and baseline, and the destination keeps its start. Normal
  propagation can push following unlocked entries, including the former host
  at its shortened length.
- `POST /{attractionId}/extract` creates an unlocked standalone entry with
  the saved contribution, even if the current source duration or closure
  would prevent scheduling another entry. Send `date` and an optional `beforeEntryId`;
  omit it for the end of the day. The server derives the start from the
  position after shortening the host. Supply `startTime` on an empty day only.
  Confirm removal of a saved transfer between the entries at the insertion
  point with `transfersToRemoveAtInsertionPoint`.
- `DELETE /{attractionId}` removes just that member, subtracting its saved
  contribution from the host's current total.

To delete the whole host entry, include `groupedAttractionIdsToRemove` with all
members in addition to any `transfersToRemove`. All eligible members become
independently unscheduled. A board exclusion or deletion uses the same fields
in its existing itinerary removal payload. For a member, send its `entryId`
as the host's ID without any transfer or group removals. A host board action
affects only the host's board membership, not that of its former members.
These changes are atomic; stale confirmations reject without writing. Group
changes are relevant after a check even if the group's total stays the same.
Itinerary changes never copy or clear trip notes.
When saving multiple Prepare changes, the client removes consequences
already covered by earlier changes in that save, such as a member already
unscheduled when its host was removed.

## Location-grouped Attraction Search

Country and region attraction searches always group results by location.
Country results are ordered by region name, then city name; region results are
ordered by city name. Attractions without a city come first within their region.
Within each location, the API keeps newest-first modification time (creation time
when never modified), then identifier order. Filters apply before pagination.
The UI groups results by visit status first: not visited, worth another visit,
visited and done, then permanently closed. Stable frontend sorting preserves the
API's region/city order within each status group.