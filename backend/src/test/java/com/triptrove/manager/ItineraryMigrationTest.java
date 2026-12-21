package com.triptrove.manager;

import com.triptrove.manager.domain.model.ItineraryTiming;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.time.LocalDate;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Testcontainers
class ItineraryMigrationTest {
    private static final int PRE_ITINERARY_CHANGESETS = 13;
    private static final int PRE_TIMING_CHANGE_FLAGS = PRE_ITINERARY_CHANGESETS + 2;
    private static final int PRE_DAY_NOTE_CHANGESETS = 20;
    private static final int PRE_TRANSFER_CHANGESETS = PRE_DAY_NOTE_CHANGESETS + 1;
    private static final int PRE_FACTS_CUTOVER_CHANGESETS = 37;
    private static final String EXCLUDE_FACTS_CUTOVER = "!trip-facts-cutover";

    @Container
    private final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    private MigrationDatabase database;
    private JdbcClient jdbc;

    @BeforeEach
    void connect() {
        database = new MigrationDatabase(postgres);
        jdbc = database.client();
    }

    @Test
    void backfillsExistingTripsWithoutChangingSavedPlanningOrOverwritingItinerariesOnRerun() throws Exception {
        database.migrateTo(PRE_ITINERARY_CHANGESETS);
        database.loadAttractions();
        jdbc.sql("DELETE FROM trip_attraction WHERE trip_id <> 1").update();
        jdbc.sql("DELETE FROM trip WHERE id <> 1").update();
        jdbc.sql("""
                UPDATE trip SET name = 'Archived', trip_start_date = '2024-08-31', trip_end_date = '2024-09-02'
                WHERE id = 1
                """).update();
        jdbc.sql("""
                INSERT INTO trip (name, trip_start_date, trip_end_date, created_on, archived) VALUES
                   ('Past empty board', '2025-01-01', '2025-01-01', '2024-01-01', false),
                   ('Active empty board', '2099-12-31', '2100-01-01', '2024-01-01', false)
                """).update();
        jdbc.sql("""
                UPDATE trip_attraction
                SET working_hours = 'Mon by request', visit_time = 'as long as needed',
                    note = 'Trip note', status = 'VISITED', review_note = 'Visit note', would_visit_again = true
                WHERE trip_id = 1 AND attraction_id = 1
                """).update();
        var tripRows = jdbc.sql("SELECT to_jsonb(t)::text FROM trip t ORDER BY t.id").query(String.class).list();
        var boardRows = jdbc.sql("SELECT to_jsonb(ta)::text FROM trip_attraction ta ORDER BY ta.id").query(String.class).list();

        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("""
                SELECT t.name || ': ' || d.date FROM trip t JOIN itinerary_day d ON d.trip_id = t.id
                ORDER BY t.id, d.date
                """).query(String.class).list()).containsExactly(
                "Archived: 2024-08-31", "Archived: 2024-09-01", "Archived: 2024-09-02",
                "Past empty board: 2025-01-01",
                "Active empty board: 2099-12-31", "Active empty board: 2100-01-01");
        assertThat(jdbc.sql("SELECT count(*) FROM itinerary").query(Integer.class).single()).isEqualTo(3);
        assertThat(jdbc.sql("""
                SELECT count(*) FROM itinerary WHERE time_zone IS NOT NULL OR last_checked_at IS NOT NULL
                """).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT to_jsonb(t)::text FROM trip t ORDER BY t.id").query(String.class).list())
                .containsExactlyElementsOf(tripRows);
        assertThat(jdbc.sql("""
                SELECT (to_jsonb(ta) - 'watched_source_versions')::text FROM trip_attraction ta ORDER BY ta.id
                """).query(String.class).list())
                .containsExactlyElementsOf(boardRows);

        jdbc.sql("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade', last_checked_at = '2025-04-03T10:00:00Z'
                WHERE trip_id = 1
                """).update();
        var itineraries = jdbc.sql("SELECT to_jsonb(i)::text FROM itinerary i ORDER BY i.trip_id").query(String.class).list();
        var days = jdbc.sql("SELECT to_jsonb(d)::text FROM itinerary_day d ORDER BY d.id").query(String.class).list();

        jdbc.sql("DELETE FROM databasechangelog WHERE id = '0012-create-itinerary'").update();
        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("SELECT to_jsonb(i)::text FROM itinerary i ORDER BY i.trip_id").query(String.class).list())
                .containsExactlyElementsOf(itineraries);
        assertThat(jdbc.sql("SELECT to_jsonb(d)::text FROM itinerary_day d ORDER BY d.id").query(String.class).list())
                .containsExactlyElementsOf(days);
    }

    @Test
    void initializesChangeFlagsAndPreservesLocalTimingAndPendingChangesOnRerun() throws Exception {
        database.migrateTo(PRE_TIMING_CHANGE_FLAGS);
        database.loadAttractions();
        jdbc.sql("INSERT INTO itinerary(trip_id, time_zone) VALUES (1, 'Europe/Belgrade')").update();
        jdbc.sql("INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2027-10-31')").update();
        jdbc.sql("""
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, second_start_occurrence, planned_minutes, fixed_start)
                VALUES (1, '2027-10-31', 1, 1, 'Europe/Belgrade', '02:30', false, 30, false),
                       (1, '2027-10-31', 2, 2, 'Europe/Belgrade', '02:30', true, 30, false),
                       (1, '2027-10-31', 3, 3, 'Asia/Bangkok', '10:00:15.123456', null, 120, false)
                """).update();
        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("SELECT start_changed_since_check FROM itinerary_entry ORDER BY path_position").query(Boolean.class).list()).containsExactly(false, false, false);
        assertThat(jdbc.sql("SELECT planned_length_changed_since_check FROM itinerary_entry ORDER BY path_position").query(Boolean.class).list()).containsExactly(false, false, false);

        jdbc.sql("UPDATE itinerary_entry SET start_changed_since_check = true WHERE attraction_id = 1").update();
        jdbc.sql("UPDATE itinerary_entry SET planned_length_changed_since_check = true WHERE attraction_id = 2").update();
        jdbc.sql("DELETE FROM databasechangelog WHERE id = '0012-create-itinerary'").update();
        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'itinerary_entry'
                """).query(String.class).list())
                .contains("date", "start_time", "second_start_occurrence", "planned_minutes")
                .doesNotContain("start_local", "start_offset_seconds", "end_local", "end_offset_seconds",
                        "start_before_change", "occurrence_before_change", "length_before_change");
        assertThat(jdbc.sql("SELECT start_changed_since_check FROM itinerary_entry ORDER BY path_position").query(Boolean.class).list()).containsExactly(true, false, false);
        assertThat(jdbc.sql("SELECT planned_length_changed_since_check FROM itinerary_entry ORDER BY path_position").query(Boolean.class).list()).containsExactly(false, true, false);
        assertThat(jdbc.sql("""
                SELECT second_start_occurrence FROM itinerary_entry ORDER BY path_position
                """).query(Boolean.class).list()).containsExactly(false, true, null);
        assertThat(jdbc.sql("""
                SELECT (date + start_time)::text || '/' || planned_minutes FROM itinerary_entry ORDER BY path_position
                """).query(String.class).list()).containsExactly("2027-10-31 02:30:00/30", "2027-10-31 02:30:00/30",
                "2027-10-31 10:00:15.123456/120");
        var museum = jdbc.sql("""
                SELECT zone_id, date, start_time, second_start_occurrence, planned_minutes
                FROM itinerary_entry WHERE attraction_id = 3
                """).query((rs, row) -> new ItineraryTiming(rs.getString("zone_id"),
                rs.getObject("date", LocalDate.class), rs.getObject("start_time", LocalTime.class),
                rs.getObject("second_start_occurrence", Boolean.class), rs.getInt("planned_minutes"))).single();
        assertThat(museum.start().toString()).isEqualTo("2027-10-31T10:00:15.123456+07:00");
        assertThat(museum.end().toString()).isEqualTo("2027-10-31T12:00:15.123456+07:00");
    }

    @Test
    void addingDayNotesPreservesAttractionNotesAndTheItineraryCheckContext() throws Exception {
        database.migrateTo(PRE_DAY_NOTE_CHANGESETS);
        database.loadAttractions();
        jdbc.sql("UPDATE trip_attraction SET note = 'Side entrance' WHERE trip_id = 1 AND attraction_id = 1").update();
        jdbc.sql("""
                INSERT INTO itinerary(trip_id, time_zone, last_checked_at)
                VALUES (1, 'Europe/Belgrade', '2027-10-30T18:00:00Z')
                """).update();
        jdbc.sql("INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2027-10-31')").update();
        jdbc.sql("""
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, '2027-10-31', 1, 1, 'Europe/Belgrade', '09:00', 30, false)
                """).update();
        var checkContextQuery = """
                SELECT itinerary_check_context(trip_id, time_zone, last_checked_at)
                FROM itinerary WHERE trip_id = 1
                """;
        var checkContext = jdbc.sql(checkContextQuery).query(String.class).single();

        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("SELECT note FROM itinerary_day WHERE trip_id = 1").query().singleRow())
                .containsEntry("note", null);
        jdbc.sql("UPDATE itinerary_day SET note = 'Bring the tickets' WHERE trip_id = 1").update();

        assertThat(jdbc.sql("SELECT note FROM trip_attraction WHERE trip_id = 1 AND attraction_id = 1").query(String.class).single())
                .isEqualTo("Side entrance");
        assertThat(jdbc.sql("SELECT note FROM itinerary_day WHERE trip_id = 1").query(String.class).single())
                .isEqualTo("Bring the tickets");
        assertThat(jdbc.sql(checkContextQuery).query(String.class).single()).isEqualTo(checkContext);
    }

    @Test
    void addingTransfersPreservesSavedEntriesAndTracksTransferChanges() throws Exception {
        database.migrateTo(PRE_TRANSFER_CHANGESETS);
        database.loadAttractions();
        jdbc.sql("""
                INSERT INTO itinerary(trip_id, time_zone, last_checked_at)
                VALUES (1, 'Europe/Belgrade', '2027-10-30T18:00:00Z')
                """).update();
        jdbc.sql("INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2027-10-31')").update();
        jdbc.sql("""
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, '2027-10-31', 1, 1, 'Europe/Belgrade', '09:00', 30, false),
                       (1, '2027-10-31', 2, 2, 'Europe/Belgrade', '10:00', 30, true)
                """).update();
        var entriesBeforeMigration = jdbc.sql("""
                SELECT to_jsonb(entry)::text FROM itinerary_entry entry ORDER BY path_position
                """).query(String.class).list();
        var checkContextQuery = """
                SELECT itinerary_check_context(trip_id, time_zone, last_checked_at)
                FROM itinerary WHERE trip_id = 1
                """;
        var initialCheckContext = jdbc.sql(checkContextQuery).query(String.class).single();

        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("SELECT count(*) FROM itinerary_transfer_step").query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("""
                SELECT (to_jsonb(entry) - ARRAY['transfer_to_entry_id',
                    'transfer_note', 'transfer_changed_since_check', 'group_changed_since_check',
                    'item_kind', 'item_name', 'item_note', 'item_changed_since_check',
                    'transport_mode', 'transport_origin', 'transport_destination',
                    'transport_destination_zone', 'transfer_destination_zone', 'stay_id',
                    'alternative_id', 'alternative_originator'])::text
                FROM itinerary_entry entry ORDER BY path_position
                """).query(String.class).list()).containsExactlyElementsOf(entriesBeforeMigration);
        assertThat(jdbc.sql("SELECT group_changed_since_check FROM itinerary_entry").query(Boolean.class).list())
                .containsExactly(false, false);
        assertThat(jdbc.sql("""
                SELECT count(*) FROM itinerary_entry
                WHERE item_kind IS NOT NULL OR item_name IS NOT NULL OR item_note IS NOT NULL OR item_changed_since_check
                    OR transport_mode IS NOT NULL OR transport_origin IS NOT NULL OR transport_destination IS NOT NULL
                    OR transport_destination_zone IS NOT NULL OR transfer_destination_zone IS NOT NULL
                    OR stay_id IS NOT NULL OR alternative_id IS NOT NULL OR alternative_originator
                """).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM itinerary_stay").query(Integer.class).single()).isZero();
        assertThat(jdbc.sql(checkContextQuery).query(String.class).single()).isEqualTo(initialCheckContext);
        assertThat(jdbc.sql("""
                SELECT itinerary_alternative_check_context(trip_id, time_zone, last_checked_at, dates_changed_since_check)
                FROM itinerary WHERE trip_id = 1
                """).query(String.class).single()).isEqualTo(initialCheckContext);
        assertThat(jdbc.sql("""
                SELECT itinerary_transfer_distance_check_context(trip_id, time_zone, last_checked_at, dates_changed_since_check)
                FROM itinerary WHERE trip_id = 1
                """).query(String.class).single()).isEqualTo(initialCheckContext);

        jdbc.sql("""
                WITH connected AS (
                    UPDATE itinerary_entry departure SET transfer_to_entry_id = arrival.id,
                        transfer_note = 'Use the side gate', transfer_changed_since_check = true
                    FROM itinerary_entry arrival
                    WHERE departure.attraction_id = 1 AND arrival.attraction_id = 2
                    RETURNING departure.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes)
                SELECT id, 1, 'BUS', 15 FROM connected
                """).update();
        var entries = jdbc.sql("""
                SELECT to_jsonb(entry)::text FROM itinerary_entry entry ORDER BY path_position
                """).query(String.class).list();
        var checkContext = jdbc.sql(checkContextQuery).query(String.class).single();
        assertThat(checkContext).isNotBlank().isNotEqualTo(initialCheckContext);

        database.migrate(EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("""
                SELECT to_jsonb(entry)::text FROM itinerary_entry entry ORDER BY path_position
                """).query(String.class).list()).containsExactlyElementsOf(entries);
        assertThat(jdbc.sql(checkContextQuery).query(String.class).single()).isEqualTo(checkContext);

        jdbc.sql("""
                UPDATE itinerary_transfer_step step SET minutes = 20
                FROM itinerary_entry departure WHERE departure.id = step.from_entry_id AND departure.attraction_id = 1
                """).update();

        assertThat(jdbc.sql(checkContextQuery).query(String.class).single()).isNotEqualTo(checkContext);
        var zoneCheckContextQuery = """
                SELECT itinerary_check_context(trip_id, time_zone, last_checked_at, dates_changed_since_check)
                FROM itinerary WHERE trip_id = 1
                """;
        var beforeZoneChoice = jdbc.sql(zoneCheckContextQuery).query(String.class).single();
        assertThat(beforeZoneChoice).isEqualTo(jdbc.sql(checkContextQuery).query(String.class).single());
        jdbc.sql("UPDATE itinerary_entry SET transfer_destination_zone = 'Europe/Belgrade' WHERE attraction_id = 1").update();
        assertThat(jdbc.sql(zoneCheckContextQuery).query(String.class).single()).isNotEqualTo(beforeZoneChoice);
    }

    @Test
    void oneMigrationMovesLegacyTransfersDirectlyIntoOrderedRows() throws Exception {
        database.migrateTo(PRE_FACTS_CUTOVER_CHANGESETS);
        database.loadAttractions();
        jdbc.sql("""
                INSERT INTO itinerary(trip_id, time_zone, last_checked_at)
                VALUES (1, 'Europe/Belgrade', '2027-10-30T18:00:00Z');
                INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2027-10-31');
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, '2027-10-31', 1, 1, 'Europe/Belgrade', '09:00', 30, false),
                       (1, '2027-10-31', 2, 2, 'Europe/Paris', '10:00', 30, true),
                       (1, '2027-10-31', 3, 3, 'Europe/Paris', '11:00', 30, false);
                UPDATE itinerary_entry departure SET transfer_to_entry_id = arrival.id, transfer_mode = 'BUS',
                    transfer_minutes = 15, transfer_note = 'Side gate', transfer_destination_zone = 'Europe/Paris',
                    transfer_distance_km = 0.000
                FROM itinerary_entry arrival WHERE departure.attraction_id = 1 AND arrival.attraction_id = 2;
                UPDATE itinerary_entry departure SET transfer_to_entry_id = arrival.id, transfer_mode = 'WALKING',
                    transfer_minutes = 0
                FROM itinerary_entry arrival WHERE departure.attraction_id = 2 AND arrival.attraction_id = 3
                """).update();
        var context = """
                SELECT itinerary_day_move_check_context(trip_id, time_zone, last_checked_at,
                    dates_changed_since_check, day_moves_since_check) FROM itinerary WHERE trip_id = 1
                """;
        var before = jdbc.sql(context).query(String.class).single();

        database.migrateTo(1, EXCLUDE_FACTS_CUTOVER);

        assertThat(jdbc.sql("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'itinerary_entry' AND starts_with(column_name, 'transfer_')
                """).query(String.class).list()).containsExactlyInAnyOrder(
                "transfer_to_entry_id", "transfer_note", "transfer_destination_zone", "transfer_changed_since_check");
        assertThat(jdbc.sql("""
                SELECT step.position = 1 AND step.mode = 'BUS' AND step.minutes = 15 AND step.distance_km = 0
                    AND departure.transfer_note = 'Side gate' AND departure.transfer_destination_zone = 'Europe/Paris'
                    AND arrival.attraction_id = 2
                FROM itinerary_entry departure JOIN itinerary_entry arrival ON arrival.id = departure.transfer_to_entry_id
                JOIN itinerary_transfer_step step ON step.from_entry_id = departure.id
                WHERE departure.attraction_id = 1
                """).query(Boolean.class).single()).isTrue();
        assertThat(jdbc.sql("""
                SELECT step.position = 1 AND step.mode = 'WALKING' AND step.minutes = 0 AND step.distance_km IS NULL
                FROM itinerary_transfer_step step
                JOIN itinerary_entry departure ON departure.id = step.from_entry_id
                WHERE departure.attraction_id = 2
                """).query(Boolean.class).single()).isTrue();
        assertThat(jdbc.sql("""
                SELECT count(*) FROM itinerary_transfer_step step
                JOIN itinerary_entry departure ON departure.id = step.from_entry_id
                WHERE departure.attraction_id = 3
                """).query(Integer.class).single()).isZero();
        assertThat(jdbc.sql(context).query(String.class).single()).isEqualTo(before);
        assertThat(jdbc.sql("SELECT to_regprocedure('itinerary_transfer_steps_for_entry(bigint)') IS NULL")
                .query(Boolean.class).single()).isTrue();
    }

    @Test
    void transferStepConstraintsProtectTheSequenceAndDisconnectingClearsTheRows() throws Exception {
        database.migrate(EXCLUDE_FACTS_CUTOVER);
        database.loadAttractions();
        jdbc.sql("""
                INSERT INTO itinerary(trip_id, time_zone, last_checked_at)
                VALUES (1, 'Europe/Belgrade', '2027-10-30T18:00:00Z');
                INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2027-10-31');
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, '2027-10-31', 1, 1, 'Europe/Belgrade', '09:00', 30, false),
                       (1, '2027-10-31', 2, 2, 'Europe/Paris', '10:00', 30, true);
                WITH connected AS (
                    UPDATE itinerary_entry departure SET transfer_to_entry_id = arrival.id, transfer_note = 'Station exit',
                        transfer_destination_zone = 'Europe/Paris'
                    FROM itinerary_entry arrival WHERE departure.attraction_id = 1 AND arrival.attraction_id = 2
                    RETURNING departure.id
                )
                INSERT INTO itinerary_transfer_step (from_entry_id, position, mode, minutes, distance_km)
                SELECT id, step.position, step.mode, step.minutes, step.distance_km
                FROM connected CROSS JOIN (VALUES (1, 'WALKING', 0, 0), (2, 'TRAIN', 16, NULL), (3, 'WALKING', 4, 0.125))
                    AS step(position, mode, minutes, distance_km)
                """).update();
        var context = """
                SELECT itinerary_day_move_check_context(trip_id, time_zone, last_checked_at,
                    dates_changed_since_check, day_moves_since_check) FROM itinerary WHERE trip_id = 1
                """;
        var before = jdbc.sql(context).query(String.class).single();

        assertThatThrownBy(() -> jdbc.sql("UPDATE itinerary_transfer_step SET position = 5 WHERE position = 3").update())
                .hasMessageContaining("Invalid transfer steps for itinerary entry");
        assertThatThrownBy(() -> jdbc.sql("UPDATE itinerary_transfer_step SET minutes = 0 WHERE mode = 'TRAIN'").update())
                .hasMessageContaining("Invalid transfer steps for itinerary entry");
        assertThat(jdbc.sql(context).query(String.class).single()).isEqualTo(before);
        jdbc.sql("""
                UPDATE itinerary_entry SET transfer_to_entry_id = NULL, transfer_note = NULL,
                    transfer_destination_zone = NULL, transfer_changed_since_check = true
                WHERE attraction_id = 1
                """).update();
        assertThat(jdbc.sql("SELECT count(*) FROM itinerary_transfer_step").query(Integer.class).single()).isZero();
    }

    @Test
    void reportsInvalidDatesWithoutCreatingItineraryTables() throws Exception {
        database.migrateTo(PRE_ITINERARY_CHANGESETS);
        jdbc.sql("""
                INSERT INTO trip (id, name, trip_start_date, trip_end_date, created_on, archived) VALUES
                   (31, 'Reversed', '2025-03-02', '2025-03-01', '2024-01-01', false),
                   (32, 'Infinite', '2025-03-01', 'infinity', '2024-01-01', false),
                   (33, 'Valid', '2025-03-01', '2025-03-01', '2024-01-01', false)
                """).update();

        assertThatThrownBy(() -> database.migrate(EXCLUDE_FACTS_CUTOVER))
                .hasStackTraceContaining("Invalid saved trip dates; cannot initialize itineraries")
                .hasStackTraceContaining("31 (2025-03-02 to 2025-03-01)")
                .hasStackTraceContaining("32 (2025-03-01 to infinity)");
        assertThat(jdbc.sql("""
                SELECT count(*) FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name IN ('itinerary', 'itinerary_day', 'itinerary_entry')
                """).query(Integer.class).single()).isZero();
    }
}
