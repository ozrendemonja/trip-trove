--liquibase formatted sql

--changeset trip-trove:0036-prepare-approved-trip-facts labels:trip-facts-cutover splitStatements:false runInTransaction:true
--preconditions onFail:CONTINUE
--precondition-sql-check expectedResult:1 SELECT (to_regclass('trip_fact_cutover_review') IS NULL)::int
--precondition-sql-check expectedResult:0 SELECT count(*) FROM pg_attribute WHERE attrelid = 'trip_attraction'::regclass AND attname = 'working_hours' AND NOT EXISTS (SELECT 1 FROM trip_attraction)
SET LOCAL TIME ZONE 'UTC';

DO $prepare$
BEGIN
    -- An explicit review or empty inventory can defer preparation until the switch has already run.
    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute WHERE attrelid = 'trip_attraction'::regclass AND attname = 'working_hours'
    ) THEN
        RETURN;
    END IF;

    CREATE FUNCTION pg_temp.approved_trip_fact(scope TEXT, item_id BIGINT, field TEXT, originals JSONB, translation JSONB)
    RETURNS JSONB LANGUAGE plpgsql AS $$
    BEGIN
        -- Only an explicit JSON null was approved as absent, not a missing baseline key.
        IF originals -> field IS DISTINCT FROM 'null'::jsonb AND translation IS NULL THEN
            RAISE EXCEPTION 'Missing reviewed trip facts: no approved % translation for %:%', field, scope, item_id
                USING HINT = 'Stage an explicit trip_fact_cutover_review before retrying.';
        END IF;
        RETURN translation;
    END
    $$;

    CREATE TABLE trip_fact_cutover_review (
        scope TEXT NOT NULL, item_id BIGINT NOT NULL,
        reviewed_source JSONB NOT NULL, decision JSONB NOT NULL,
        PRIMARY KEY (scope, item_id)
    );
    REVOKE ALL ON trip_fact_cutover_review FROM PUBLIC;

    WITH durations(original, min_minutes, max_minutes) AS (VALUES
        ('0m', 0, 0),
        ('1m', 1, 1),
        ('2m', 2, 2),
        ('5m', 5, 5),
        ('5min', 5, 5),
        ('10m', 10, 10),
        ('10min', 10, 10),
        ('15min', 15, 15),
        ('30m', 30, 30),
        ('30min', 30, 30),
        ('45m', 45, 45),
        ('45min', 45, 45),
        ('1h', 60, 60),
        ('1h-2h', 60, 120),
        ('1.5h', 90, 90),
        ('1h 30m-2h', 90, 120),
        ('2h', 120, 120),
        ('2.5h', 150, 150),
        ('3h', 180, 180)
    ), hours(original, opens, closes, reopens, second_close, closed_day) AS (VALUES
        ('00-24', '00:00', '24:00', NULL, NULL, NULL),
        ('00-24h', '00:00', '24:00', NULL, NULL, NULL),
        ('05:00 - 21:00', '05:00', '21:00', NULL, NULL, NULL),
        ('07-19', '07:00', '19:00', NULL, NULL, NULL),
        ('08:00 - 20:00', '08:00', '20:00', NULL, NULL, NULL),
        ('09:30-14:00', '09:30', '14:00', NULL, NULL, NULL),
        ('09h00 - 17h30', '09:00', '17:30', NULL, NULL, NULL),
        (U&'10.00 \2013 17.00', '10:00', '17:00', NULL, NULL, NULL),
        ('10:00-18:00', '10:00', '18:00', NULL, NULL, NULL),
        ('10:00-20:00', '10:00', '20:00', NULL, NULL, NULL),
        (U&'10:00\201319:45', '10:00', '19:45', NULL, NULL, NULL),
        ('10:00 - 18:00', '10:00', '18:00', NULL, NULL, NULL),
        ('10:30 - 18:00', '10:30', '18:00', NULL, NULL, NULL),
        (U&'10am\20135pm', '10:00', '17:00', NULL, NULL, NULL),
        (U&'11\202Fam\20133:30\202Fpm', '11:00', '15:30', NULL, NULL, NULL),
        ('11:00 - 17:30', '11:00', '17:30', NULL, NULL, NULL),
        ('11:00 - 21:00', '11:00', '21:00', NULL, NULL, NULL),
        ('11:30 - 14:00', '11:30', '14:00', NULL, NULL, NULL),
        ('12-00', '12:00', '24:00', NULL, NULL, NULL),
        ('12-15', '12:00', '15:00', NULL, NULL, NULL),
        ('12:00 - 15:00 i 19:30 - 22:30', '12:00', '15:00', '19:30', '22:30', NULL),
        ('12:00 - 23:00', '12:00', '23:00', NULL, NULL, NULL),
        ('12h-15h / 19h-22h', '12:00', '15:00', '19:00', '22:00', NULL),
        ('19:00 - 21:00', '19:00', '21:00', NULL, NULL, NULL),
        ('7:30 - 16:00', '07:30', '16:00', NULL, NULL, NULL),
        (U&'8\202Fam\20136:30\202Fpm', '08:00', '18:30', NULL, NULL, NULL),
        (U&'8:00 AM \2013 12:30 PM and 1:30 PM \2013 6:30 PM', '08:00', '12:30', '13:30', '18:30', NULL),
        (U&'9.00am \2013 4.00pm', '09:00', '16:00', NULL, NULL, NULL),
        (U&'9:00 a.m. \2013 18:30 p.m.', '09:00', '18:30', NULL, NULL, NULL),
        (U&'9:00h-13:00h i 14:00h \2013 17:00h', '09:00', '13:00', '14:00', '17:00', NULL),
        (U&'9:30 AM \2013 6:30 PM', '09:30', '18:30', NULL, NULL, NULL),
        ('9h30-13h00 i 14h30- 18h00', '09:30', '13:00', '14:30', '18:00', NULL),
        (U&'Monday \2013 closed, 9:30 a.m. \2013 4 p.m', '09:30', '16:00', NULL, NULL, 'MONDAY'),
        ('Monday to Saturday from 9:00 AM to 11:00 PM', '09:00', '23:00', NULL, NULL, 'SUNDAY')
    ), open_days AS (
        SELECT original COLLATE "C" AS original, closed_day,
               jsonb_build_object('periods', jsonb_agg(jsonb_build_object(
                   'opens', period.start_at, 'closes', period.end_at) ORDER BY period.start_at)) AS rule
        FROM hours
        CROSS JOIN LATERAL (VALUES (opens, closes), (reopens, second_close)) AS period(start_at, end_at)
        WHERE period.start_at IS NOT NULL
        GROUP BY original COLLATE "C", closed_day
    ), calendars AS (
        SELECT original, jsonb_build_object(
            'week', jsonb_object_agg(weekday, CASE WHEN weekday = closed_day THEN jsonb_build_object('state', 'CLOSED')
                ELSE rule END),
            'season', NULL, 'exceptions', '{}'::jsonb
        ) AS calendar
        FROM open_days
        CROSS JOIN unnest(ARRAY['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']) AS days(weekday)
        GROUP BY original
    )
    -- Match the complete snapshot rechecked under exclusive locks by 0036-switch-reviewed-trip-facts.
    INSERT INTO trip_fact_cutover_review (scope, item_id, reviewed_source, decision)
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
               'workingHours', fact.originals -> 'WORKING_HOURS', 'visitDuration', fact.originals -> 'VISIT_DURATION',
               'baseline', fact.baseline
           ),
           jsonb_build_object(
               'workingHoursApproved', true,
               'workingHours', pg_temp.approved_trip_fact(fact.scope, fact.item_id, 'WORKING_HOURS',
                   fact.originals, calendars.calendar),
               'visitDurationApproved', true,
               'visitDuration', pg_temp.approved_trip_fact(fact.scope, fact.item_id, 'VISIT_DURATION', fact.originals,
                   CASE WHEN duration.original IS NOT NULL THEN jsonb_build_object(
                       'minMinutes', duration.min_minutes, 'maxMinutes', duration.max_minutes) END)
           )
    FROM trip_attraction item
    JOIN trip ON trip.id = item.trip_id
    JOIN attraction ON attraction.id = item.attraction_id
    LEFT JOIN itinerary plan ON plan.trip_id = item.trip_id
    LEFT JOIN itinerary_entry entry ON entry.trip_id = item.trip_id AND entry.attraction_id = item.attraction_id
    LEFT JOIN itinerary_grouped_attraction member ON member.trip_id = item.trip_id AND member.attraction_id = item.attraction_id
    LEFT JOIN itinerary_entry host ON host.id = member.host_entry_id
    LEFT JOIN attraction host_attraction ON host_attraction.id = host.attraction_id
    CROSS JOIN LATERAL (VALUES
        ('CURRENT', item.id, itinerary_watched_values(item), NULL::jsonb),
        ('HOST', entry.id, entry.watched_source_baseline -> 'values', entry.watched_source_baseline),
        ('MEMBER', member.id, member.watched_source_baseline -> 'values', member.watched_source_baseline)
    ) AS fact(scope, item_id, originals, baseline)
    LEFT JOIN calendars ON calendars.original = (fact.originals ->> 'WORKING_HOURS') COLLATE "C"
    LEFT JOIN durations duration ON duration.original = (fact.originals ->> 'VISIT_DURATION') COLLATE "C"
    WHERE fact.item_id IS NOT NULL;

    DROP FUNCTION pg_temp.approved_trip_fact(TEXT, BIGINT, TEXT, JSONB, JSONB);
END
$prepare$;
