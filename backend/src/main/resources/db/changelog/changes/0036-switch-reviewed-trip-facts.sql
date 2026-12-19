--liquibase formatted sql

--changeset trip-trove:0036-switch-reviewed-trip-facts labels:trip-facts-cutover splitStatements:false runInTransaction:true
SET LOCAL TIME ZONE 'UTC';
LOCK TABLE trip, attraction, trip_attraction, itinerary, itinerary_entry, itinerary_grouped_attraction
    IN ACCESS EXCLUSIVE MODE NOWAIT;

CREATE TEMP VIEW reviewed_trip_fact_inventory AS
-- BEGIN REVIEW INVENTORY
SELECT fact.scope, fact.item_id,
       jsonb_build_object(
           'tripAttractionId', item.id, 'tripId', trip.id, 'tripName', trip.name,
           'tripStart', trip.trip_start_date, 'tripEnd', trip.trip_end_date,
           'attractionId', attraction.id, 'attractionName', attraction.name,
           'tripNote', item.note, 'versions', item.watched_source_versions,
           'lastCheckedAt', plan.last_checked_at AT TIME ZONE 'UTC',
           'entry', to_jsonb(entry) - 'watched_source_baseline',
           'member', to_jsonb(member) - 'watched_source_baseline',
           'memberHost', to_jsonb(host) - 'watched_source_baseline',
           'memberHostName', COALESCE(host_attraction.name, host.item_name),
           'workingHours', fact.hours, 'visitDuration', fact.duration, 'baseline', fact.baseline
       ) AS reviewed_source,
       NULL::jsonb AS decision
FROM trip_attraction item
JOIN trip ON trip.id = item.trip_id
JOIN attraction ON attraction.id = item.attraction_id
LEFT JOIN itinerary plan ON plan.trip_id = item.trip_id
LEFT JOIN itinerary_entry entry ON entry.trip_id = item.trip_id AND entry.attraction_id = item.attraction_id
LEFT JOIN itinerary_grouped_attraction member ON member.trip_id = item.trip_id AND member.attraction_id = item.attraction_id
LEFT JOIN itinerary_entry host ON host.id = member.host_entry_id
LEFT JOIN attraction host_attraction ON host_attraction.id = host.attraction_id
CROSS JOIN LATERAL (VALUES
    ('CURRENT', item.id, item.working_hours, item.visit_time, NULL::jsonb),
    ('HOST', entry.id, entry.watched_source_baseline #>> '{values,WORKING_HOURS}',
        entry.watched_source_baseline #>> '{values,VISIT_DURATION}', entry.watched_source_baseline),
    ('MEMBER', member.id, member.watched_source_baseline #>> '{values,WORKING_HOURS}',
        member.watched_source_baseline #>> '{values,VISIT_DURATION}', member.watched_source_baseline)
) AS fact(scope, item_id, hours, duration, baseline)
WHERE fact.item_id IS NOT NULL
ORDER BY fact.scope, fact.item_id;
-- END REVIEW INVENTORY

CREATE TEMP TABLE approved_trip_facts (
    scope TEXT NOT NULL, item_id BIGINT NOT NULL, trip_attraction_id BIGINT NOT NULL,
    calendar JSONB, min_minutes INTEGER, max_minutes INTEGER,
    historical_hours TEXT, historical_duration TEXT, note_append TEXT,
    PRIMARY KEY (scope, item_id)
) ON COMMIT DROP;

CREATE FUNCTION pg_temp.reviewed_trip_object(value JSONB, allowed_keys TEXT[]) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN jsonb_typeof(value) = 'object'
        THEN value - allowed_keys = '{}'::jsonb ELSE false END
$$;

CREATE FUNCTION pg_temp.reviewed_trip_date(value TEXT) RETURNS DATE
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
    IF value IS NULL OR value !~ '^(199[0-9]|20[0-9]{2})-[0-9]{2}-[0-9]{2}$' THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Expected a local date in calendar years 1990 through 2099';
    END IF;
    RETURN value::date;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Invalid local calendar date';
END
$$;

CREATE FUNCTION pg_temp.reviewed_trip_day(rule JSONB) RETURNS JSONB
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    clock_pattern CONSTANT TEXT := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
    state TEXT := rule ->> 'state';
    periods JSONB := rule -> 'periods';
    period JSONB;
    canonical JSONB[] := '{}';
    opens_at TEXT;
    closes_at TEXT;
    span TEXT;
    last_admission TEXT;
    open_minute INTEGER;
    close_minute INTEGER;
    admission_minute INTEGER;
BEGIN
    IF NOT pg_temp.reviewed_trip_object(rule, ARRAY['state', 'periods']) THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Expected a working day rule';
    END IF;
    IF state IS NOT NULL THEN
        IF state NOT IN ('CLOSED', 'UNKNOWN') OR COALESCE(periods, 'null'::jsonb) <> 'null'::jsonb THEN
            RAISE invalid_parameter_value USING MESSAGE = 'Expected a closed or unknown day without periods';
        END IF;
        RETURN jsonb_build_object('state', state, 'periods', null);
    END IF;
    IF jsonb_typeof(periods) IS DISTINCT FROM 'array' OR periods = '[]'::jsonb THEN
        RAISE invalid_parameter_value USING MESSAGE = 'An open day requires at least one opening period';
    END IF;

    FOR period IN SELECT items.value FROM jsonb_array_elements(periods) AS items LOOP
        IF NOT pg_temp.reviewed_trip_object(period, ARRAY['opens', 'closes', 'span', 'lastAdmission']) THEN
            RAISE invalid_parameter_value USING MESSAGE = 'Expected an opening period';
        END IF;
        opens_at := period ->> 'opens';
        closes_at := period ->> 'closes';
        span := period ->> 'span';
        last_admission := period ->> 'lastAdmission';
        IF span IS NOT NULL THEN
            IF span <> '00-24' OR opens_at IS NOT NULL OR closes_at IS NOT NULL THEN
                RAISE invalid_parameter_value USING MESSAGE = 'An all-day opening must use only span 00-24';
            END IF;
            open_minute := 0;
            close_minute := 1440;
        ELSE
            IF opens_at IS NULL OR opens_at !~ clock_pattern OR closes_at IS NULL
                OR (closes_at <> '24:00' AND closes_at !~ clock_pattern) THEN
                RAISE invalid_parameter_value USING MESSAGE = 'Expected valid opening and closing clocks';
            END IF;
            open_minute := extract(epoch FROM opens_at::time)::integer / 60;
            close_minute := extract(epoch FROM closes_at::time)::integer / 60;
            IF open_minute = close_minute THEN
                RAISE invalid_parameter_value USING MESSAGE = 'Opening and closing clocks cannot be equal';
            END IF;
            IF close_minute < open_minute THEN
                IF close_minute = 0 THEN
                    closes_at := '24:00';
                END IF;
                close_minute := close_minute + 1440;
            END IF;
            IF open_minute = 0 AND close_minute = 1440 THEN
                span := '00-24';
                opens_at := NULL;
                closes_at := NULL;
            END IF;
        END IF;
        IF last_admission IS NOT NULL THEN
            IF last_admission !~ clock_pattern THEN
                RAISE invalid_parameter_value USING MESSAGE = 'Expected a valid last admission clock';
            END IF;
            admission_minute := extract(epoch FROM last_admission::time)::integer / 60;
            IF close_minute > 1440 AND admission_minute < open_minute THEN
                admission_minute := admission_minute + 1440;
            END IF;
            IF admission_minute < open_minute OR admission_minute >= close_minute THEN
                RAISE invalid_parameter_value USING MESSAGE = 'Last admission must be within its opening period';
            END IF;
        END IF;
        canonical := array_append(canonical, jsonb_build_object(
            'opens', opens_at, 'closes', closes_at, 'span', span, 'lastAdmission', last_admission
        ));
    END LOOP;

    RETURN jsonb_build_object('state', null, 'periods', (
        SELECT jsonb_agg(opening ORDER BY (opening ->> 'opens') COLLATE "C" NULLS FIRST,
            (opening ->> 'closes') COLLATE "C" NULLS FIRST,
            (opening ->> 'lastAdmission') COLLATE "C" NULLS FIRST)
        FROM (SELECT DISTINCT unnest(canonical) AS opening) AS unique_openings
    ));
END
$$;

CREATE FUNCTION pg_temp.reviewed_trip_calendar(calendar JSONB) RETURNS JSONB
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
    weekdays CONSTANT TEXT[] := ARRAY['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
    week JSONB := calendar -> 'week';
    season JSONB := calendar -> 'season';
    exceptions JSONB := calendar -> 'exceptions';
    changed_weekdays JSONB;
    covered_from DATE;
    covered_through DATE;
BEGIN
    IF NOT pg_temp.reviewed_trip_object(calendar, ARRAY['week', 'season', 'exceptions'])
        OR NOT (calendar ?& ARRAY['week', 'season', 'exceptions']) THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Expected a complete calendar';
    END IF;
    IF NOT pg_temp.reviewed_trip_object(week, weekdays) OR NOT (week ?& weekdays) THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Working hours must describe all seven weekdays';
    END IF;
    IF jsonb_typeof(exceptions) IS DISTINCT FROM 'object' THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Working hours require a map of date exceptions';
    END IF;
    IF season <> 'null'::jsonb THEN
        changed_weekdays := season -> 'weekdays';
        IF NOT pg_temp.reviewed_trip_object(season, ARRAY['coveredFrom', 'coveredThrough', 'effectiveFrom', 'weekdays'])
            OR NOT pg_temp.reviewed_trip_object(changed_weekdays, weekdays) OR changed_weekdays = '{}'::jsonb THEN
            RAISE invalid_parameter_value USING MESSAGE = 'A season requires valid dates and changed weekdays';
        END IF;
        covered_from := pg_temp.reviewed_trip_date(season ->> 'coveredFrom');
        covered_through := pg_temp.reviewed_trip_date(season ->> 'coveredThrough');
        PERFORM pg_temp.reviewed_trip_date(season ->> 'effectiveFrom');
        IF covered_through < covered_from THEN
            RAISE invalid_parameter_value USING MESSAGE = 'A season cannot end before its confirmed start';
        END IF;
        -- Use Hibernate's stored LocalDate shape, not the ISO strings in the review input.
        season := jsonb_build_object(
            'coveredFrom', string_to_array(season ->> 'coveredFrom', '-')::integer[],
            'coveredThrough', string_to_array(season ->> 'coveredThrough', '-')::integer[],
            'effectiveFrom', string_to_array(season ->> 'effectiveFrom', '-')::integer[],
            'weekdays', (SELECT jsonb_object_agg(key, pg_temp.reviewed_trip_day(value)) FROM jsonb_each(changed_weekdays))
        );
    END IF;

    RETURN jsonb_build_object(
        'week', (SELECT jsonb_object_agg(key, pg_temp.reviewed_trip_day(value)) FROM jsonb_each(week)),
        'season', season,
        'exceptions', COALESCE((
            SELECT jsonb_object_agg(to_char(pg_temp.reviewed_trip_date(key), 'YYYY-MM-DD'), pg_temp.reviewed_trip_day(value))
            FROM jsonb_each(exceptions)
        ), '{}'::jsonb)
    );
END
$$;

DO $$
DECLARE
    whitespace CONSTANT TEXT := U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\1680\2000\2001\2002\2003\2004\2005\2006\2008\2009\200A\2028\2029\205F\3000';
    item RECORD;
    baseline JSONB;
    decision JSONB;
    estimate JSONB;
    calendar JSONB;
    min_minutes NUMERIC;
    max_minutes NUMERIC;
    original_hours TEXT;
    original_duration TEXT;
    note_decision JSONB;
    note_append TEXT;
    new_note TEXT;
BEGIN
    IF to_regclass('trip_fact_cutover_review') IS NULL THEN
        IF EXISTS (SELECT 1 FROM trip_attraction) THEN
            RAISE EXCEPTION 'Missing reviewed trip facts';
        END IF;
        RETURN;
    END IF;
    LOCK TABLE trip_fact_cutover_review IN ACCESS EXCLUSIVE MODE NOWAIT;

    FOR item IN
        SELECT COALESCE(live.scope, review.scope) AS scope, COALESCE(live.item_id, review.item_id) AS item_id,
               live.reviewed_source AS source, review.item_id AS reviewed_id,
               live.reviewed_source = review.reviewed_source AS matches, review.decision
        FROM pg_temp.reviewed_trip_fact_inventory live FULL JOIN trip_fact_cutover_review review USING (scope, item_id)
    LOOP
        IF item.reviewed_id IS NULL OR item.source IS NULL THEN
            RAISE EXCEPTION 'Missing or unexpected review item for %:%', item.scope, item.item_id;
        END IF;
        IF item.matches IS NOT TRUE THEN
            RAISE EXCEPTION 'Reviewed trip fact input changed for %:%', item.scope, item.item_id;
        END IF;
        baseline := item.source -> 'baseline';
        IF item.scope <> 'CURRENT' AND (
            jsonb_typeof(baseline -> 'versions') IS DISTINCT FROM 'object'
            OR jsonb_typeof(baseline -> 'labels') IS DISTINCT FROM 'object'
            OR EXISTS (
                SELECT 1 FROM unnest(ARRAY['WORKING_HOURS', 'VISIT_DURATION', 'TRIP_NOTE']) AS watched(field)
                WHERE COALESCE(jsonb_typeof(baseline -> 'values' -> field), '') NOT IN ('null', 'string')
            )
        ) THEN
            RAISE EXCEPTION 'Missing or invalid legacy baseline for %:%', item.scope, item.item_id;
        END IF;

        decision := item.decision;
        IF decision IS NULL OR decision = 'null'::jsonb THEN
            RAISE EXCEPTION 'Missing approvals for %:%', item.scope, item.item_id;
        END IF;
        IF NOT pg_temp.reviewed_trip_object(decision,
                ARRAY['workingHoursApproved', 'workingHours', 'visitDurationApproved', 'visitDuration', 'noteAppend'])
            OR NOT (decision ?& ARRAY['workingHours', 'visitDuration']) THEN
            RAISE EXCEPTION 'Invalid trip fact translation: expected a typed review decision for %:%', item.scope, item.item_id;
        END IF;
        IF decision -> 'workingHoursApproved' IS DISTINCT FROM 'true'::jsonb
            OR decision -> 'visitDurationApproved' IS DISTINCT FROM 'true'::jsonb THEN
            RAISE EXCEPTION 'Missing approvals for %:%', item.scope, item.item_id;
        END IF;

        estimate := NULLIF(decision -> 'visitDuration', 'null'::jsonb);
        min_minutes := NULL;
        max_minutes := NULL;
        IF estimate IS NOT NULL THEN
            IF NOT pg_temp.reviewed_trip_object(estimate, ARRAY['minMinutes', 'maxMinutes']) THEN
                RAISE EXCEPTION 'Invalid trip fact translation: expected visit duration bounds for %:%', item.scope, item.item_id;
            END IF;
            IF estimate ->> 'minMinutes' IS NULL OR estimate ->> 'maxMinutes' IS NULL THEN
                RAISE EXCEPTION 'Invalid trip fact translation: visit duration requires both minute bounds for %:%', item.scope, item.item_id;
            END IF;
            IF jsonb_typeof(estimate -> 'minMinutes') <> 'number' OR estimate ->> 'minMinutes' !~ '^-?[0-9]+$'
                OR jsonb_typeof(estimate -> 'maxMinutes') <> 'number' OR estimate ->> 'maxMinutes' !~ '^-?[0-9]+$' THEN
                RAISE EXCEPTION 'Invalid trip fact translation: visit duration requires integer minute bounds for %:%', item.scope, item.item_id;
            END IF;
            min_minutes := (estimate ->> 'minMinutes')::numeric;
            max_minutes := (estimate ->> 'maxMinutes')::numeric;
            IF min_minutes < 0 OR min_minutes > max_minutes OR max_minutes > 2147483647 THEN
                RAISE EXCEPTION 'Invalid trip fact translation: expected 0 <= minMinutes <= maxMinutes <= 2147483647 for %:%',
                    item.scope, item.item_id;
            END IF;
        END IF;
        BEGIN
            calendar := pg_temp.reviewed_trip_calendar(NULLIF(decision -> 'workingHours', 'null'::jsonb));
        EXCEPTION WHEN invalid_parameter_value THEN
            RAISE EXCEPTION 'Invalid trip fact translation for %:%: %', item.scope, item.item_id, SQLERRM;
        END;
        original_hours := item.source ->> 'workingHours';
        original_duration := item.source ->> 'visitDuration';
        IF (calendar IS NOT NULL AND COALESCE(btrim(original_hours, whitespace), '') = '')
            OR (estimate IS NOT NULL AND COALESCE(btrim(original_duration, whitespace), '') = '') THEN
            RAISE EXCEPTION 'An absent fact cannot gain a value at cutover for %:%', item.scope, item.item_id;
        END IF;

        note_decision := NULLIF(decision -> 'noteAppend', 'null'::jsonb);
        note_append := NULL;
        IF note_decision IS NOT NULL THEN
            IF item.scope <> 'CURRENT' OR note_decision -> 'approved' IS DISTINCT FROM 'true'::jsonb THEN
                RAISE EXCEPTION 'Only current trip facts may have a separately approved note addition for %:%', item.scope, item.item_id;
            END IF;
            IF NOT pg_temp.reviewed_trip_object(note_decision, ARRAY['approved', 'text'])
                OR jsonb_typeof(note_decision -> 'text') IS DISTINCT FROM 'string'
                OR btrim(note_decision ->> 'text', whitespace) = '' THEN
                RAISE EXCEPTION 'Invalid trip note addition for %:%', item.scope, item.item_id;
            END IF;
            note_append := note_decision ->> 'text';
            new_note := COALESCE((item.source ->> 'tripNote') || E'\n\n', '') || note_append;
            -- The application's note limit counts UTF-16 code units.
            IF char_length(new_note) + (
                SELECT count(*) FROM regexp_split_to_table(new_note, '') AS characters(ch)
                WHERE octet_length(convert_to(ch, 'UTF8')) = 4
            ) > 512 THEN
                RAISE EXCEPTION 'Invalid trip note addition for %:%', item.scope, item.item_id;
            END IF;
        END IF;

        INSERT INTO pg_temp.approved_trip_facts VALUES (
            item.scope, item.item_id, (item.source ->> 'tripAttractionId')::bigint,
            calendar, min_minutes::integer, max_minutes::integer,
            CASE WHEN item.scope <> 'CURRENT' AND calendar IS NULL AND btrim(original_hours, whitespace) <> ''
                THEN original_hours END,
            CASE WHEN item.scope <> 'CURRENT' AND estimate IS NULL AND btrim(original_duration, whitespace) <> ''
                THEN original_duration END,
            note_append
        );
    END LOOP;
END
$$;

DROP VIEW pg_temp.reviewed_trip_fact_inventory;
DROP FUNCTION pg_temp.reviewed_trip_calendar(JSONB);
DROP FUNCTION pg_temp.reviewed_trip_day(JSONB);
DROP FUNCTION pg_temp.reviewed_trip_date(TEXT);
DROP FUNCTION pg_temp.reviewed_trip_object(JSONB, TEXT[]);

ALTER TABLE trip_attraction
    ADD COLUMN working_hours_calendar JSONB,
    ADD COLUMN visit_duration_min_minutes INTEGER,
    ADD COLUMN visit_duration_max_minutes INTEGER,
    ADD CONSTRAINT ck_trip_attraction_visit_duration CHECK (
        (visit_duration_min_minutes IS NULL AND visit_duration_max_minutes IS NULL)
        OR (visit_duration_min_minutes IS NOT NULL AND visit_duration_max_minutes IS NOT NULL
            AND 0 <= visit_duration_min_minutes
            AND visit_duration_min_minutes <= visit_duration_max_minutes)
    ),
    DISABLE TRIGGER track_itinerary_trip_sources;

UPDATE trip_attraction item
SET working_hours_calendar = approved.calendar,
    visit_duration_min_minutes = approved.min_minutes,
    visit_duration_max_minutes = approved.max_minutes,
    note = CASE WHEN approved.note_append IS NULL THEN item.note
        ELSE COALESCE(item.note || E'\n\n', '') || approved.note_append END
FROM pg_temp.approved_trip_facts approved
WHERE approved.scope = 'CURRENT' AND item.id = approved.item_id;

WITH baselines AS (
    SELECT 'HOST' AS scope, id, watched_source_baseline AS snapshot
    FROM itinerary_entry WHERE attraction_id IS NOT NULL
    UNION ALL
    SELECT 'MEMBER', id, watched_source_baseline FROM itinerary_grouped_attraction
), converted AS (
    SELECT baseline.scope, baseline.id, baseline.snapshot || jsonb_build_object(
        'values', (baseline.snapshot -> 'values') || jsonb_build_object(
            'WORKING_HOURS', approved.calendar::text,
            'VISIT_DURATION', 'minutes:' || approved.min_minutes || ':' || approved.max_minutes
        ) || CASE WHEN current_facts.note_append IS NULL OR
                (baseline.snapshot #> '{versions,TRIP_NOTE}') IS DISTINCT FROM
                (current_item.watched_source_versions -> 'TRIP_NOTE') THEN '{}'::jsonb
            ELSE jsonb_build_object('TRIP_NOTE',
                COALESCE((baseline.snapshot #>> '{values,TRIP_NOTE}') || E'\n\n', '')
                    || current_facts.note_append) END,
        'labels', ((baseline.snapshot -> 'labels') - 'WORKING_HOURS' - 'VISIT_DURATION')
            || jsonb_strip_nulls(jsonb_build_object(
                'WORKING_HOURS', approved.historical_hours, 'VISIT_DURATION', approved.historical_duration))
    ) AS snapshot
    FROM baselines baseline
    JOIN pg_temp.approved_trip_facts approved ON approved.scope = baseline.scope
        AND approved.item_id = baseline.id
    JOIN pg_temp.approved_trip_facts current_facts ON current_facts.scope = 'CURRENT'
        AND current_facts.item_id = approved.trip_attraction_id
    JOIN trip_attraction current_item ON current_item.id = current_facts.item_id
), updated_hosts AS (
    UPDATE itinerary_entry entry SET watched_source_baseline = converted.snapshot
    FROM converted WHERE converted.scope = 'HOST' AND entry.id = converted.id
)
UPDATE itinerary_grouped_attraction member SET watched_source_baseline = converted.snapshot
FROM converted WHERE converted.scope = 'MEMBER' AND member.id = converted.id;

CREATE OR REPLACE FUNCTION itinerary_watched_values(item trip_attraction) RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object(
        'WORKING_HOURS', item.working_hours_calendar::text,
        'VISIT_DURATION', 'minutes:' || item.visit_duration_min_minutes || ':' || item.visit_duration_max_minutes,
        'MUST_VISIT', CASE WHEN item.must_visit THEN 'YES' ELSE 'NO' END,
        'IMPORTANCE', CASE item.attraction_group
            WHEN 'PRIMARY' THEN CASE WHEN item.must_visit THEN 'MUST_SEE' ELSE 'WORTH_SEEING' END
            WHEN 'SECONDARY' THEN CASE WHEN item.must_visit THEN 'FIT_IN_NEARBY' ELSE 'IF_PASSING_BY' END
            ELSE item.attraction_group
        END,
        'TRIP_NOTE', item.note
    )
$$;

ALTER TABLE trip_attraction
    DROP COLUMN working_hours,
    DROP COLUMN visit_time,
    ENABLE TRIGGER track_itinerary_trip_sources;
DROP TABLE IF EXISTS trip_fact_cutover_review;
