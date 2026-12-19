# Liquibase changesets

Place individual changeset files (`.yaml`, `.xml`, or `.sql`) in [changes/](./changes/).
Liquibase scans that directory via `includeAll` in [db.changelog-master.yaml](./db.changelog-master.yaml).
Keep documentation outside it so only changelogs are parsed.

Naming convention (recommended):
`NNNN-short-description.yaml` (e.g. `0001-init-schema.yaml`).

Notes:

- `spring.jpa.hibernate.ddl-auto` is set to `validate`. Liquibase owns all
  schema changes; Hibernate only checks that the entities still match the
  database produced by the changelog. To evolve the schema, add a new
  `NNNN-*.yaml` changeset in `changes/` (do **not** edit existing applied changesets).
- The baseline (`0001-init-schema.yaml`) carries an
  `onFail: MARK_RAN` precondition checking for the absence of the `continent`
  table, so environments where Hibernate previously created the schema simply
  record the changeset as applied instead of attempting to recreate tables.

### Watched trip facts at cutover

Convert each host and grouped attraction's snapshot independently of the
current trip attraction. Preserve its versions and check reference.
`values.WORKING_HOURS` is the canonical calendar serialized as PostgreSQL
JSONB text, just as in the watched-source function. The SQL cutover
matches Hibernate's stored calendar shape, including seasonal date
arrays and normalized opening periods, so an unrelated save cannot
change that representation. `values.VISIT_DURATION`
uses `minutes:<min>:<max>`. For approved historical-only wording, put the
original in the corresponding `labels` field and leave the value null.
That wording remains readable in a change notice but is not a recorded fact
or equivalent to clearing the fact.
An approved addition to a current note does not rewrite a baseline
that already has a pending note change.