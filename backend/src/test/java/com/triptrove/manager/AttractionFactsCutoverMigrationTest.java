package com.triptrove.manager;

import com.triptrove.TripTroveApplication;
import com.triptrove.manager.application.dto.CheckItineraryRequest;
import com.triptrove.manager.application.dto.JoinItineraryAttractionRequest;
import com.triptrove.manager.application.dto.MoveItineraryDayRequest;
import com.triptrove.manager.application.dto.OpeningPeriodDTO;
import com.triptrove.manager.application.dto.ScheduleAttractionRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionVisitTimeRequest;
import com.triptrove.manager.application.dto.UpdateTripRangeRequest;
import com.triptrove.manager.application.dto.VisitDurationDTO;
import com.triptrove.manager.application.dto.WorkingDayDTO;
import com.triptrove.manager.application.dto.WorkingHoursDTO;
import liquibase.Contexts;
import liquibase.LabelExpression;
import liquibase.Liquibase;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.integration.spring.SpringResourceAccessor;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AttractionFactsCutoverMigrationTest {
    private static final String CHANGELOG = "db/changelog/db.changelog-master.yaml";
    private static final String CUTOVER = "db/changelog/changes/0036-switch-reviewed-trip-facts.sql";
    private static final int LEGACY_CHANGESETS = 37;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");
    private DriverManagerDataSource source;
    private JdbcTemplate jdbc;

    @BeforeAll
    static void startDatabase() {
        POSTGRES.start();
    }

    @BeforeEach
    void startLegacyDatabase() throws Exception {
        source = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        jdbc = new JdbcTemplate(source);
        jdbc.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
        try (var liquibase = openChangelog()) {
            liquibase.update(LEGACY_CHANGESETS, new Contexts(), new LabelExpression());
        }
        try (var connection = source.getConnection()) {
            ScriptUtils.executeSqlScript(connection, new ClassPathResource("db/attractions-test-data.sql"));
        }
        jdbc.update("""
                UPDATE trip_attraction SET working_hours = 'By appointment', visit_time = '45-60 min'
                WHERE trip_id = 1 AND attraction_id = 1
                """);
    }

    @AfterAll
    static void stopDatabase() {
        POSTGRES.stop();
    }

    @Test
    void refusesToSwitchAnExistingDatabaseWithoutTheReviewedInventory() {
        assertThatThrownBy(this::migrate).hasStackTraceContaining("Missing reviewed trip facts");

        assertThat(jdbc.queryForObject("""
                SELECT working_hours FROM trip_attraction WHERE trip_id = 1 AND attraction_id = 1
                """, String.class)).isEqualTo("By appointment");
        assertThat(jdbc.queryForList("""
                SELECT column_name FROM information_schema.columns WHERE table_name = 'trip_attraction'
                """, String.class)).contains("working_hours", "visit_time").doesNotContain("working_hours_calendar");
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource(delimiter = '~', textBlock = """
            Missing member decision ~ DELETE FROM trip_fact_cutover_review WHERE scope = 'MEMBER' ~ Missing or unexpected review item
            Unreviewed current input ~ UPDATE trip_attraction SET working_hours = 'Changed' WHERE id = 1 ~ Reviewed trip fact input changed
            Unapproved host translation ~ UPDATE trip_fact_cutover_review SET decision = decision || jsonb_build_object('workingHoursApproved', false) WHERE scope = 'HOST' ~ Missing approvals
            Unapproved note addition ~ UPDATE trip_fact_cutover_review SET decision = decision || jsonb_build_object('noteAppend', jsonb_build_object('approved', false, 'text', 'Append this')) WHERE scope = 'CURRENT' AND item_id = 1 ~ separately approved note addition
            Note exceeds the application limit ~ UPDATE trip_fact_cutover_review SET decision = decision || jsonb_build_object('noteAppend', jsonb_build_object('approved', true, 'text', repeat(chr(128640), 256))) WHERE scope = 'CURRENT' AND item_id = 1 ~ Invalid trip note addition
            Invalid member bounds ~ UPDATE trip_fact_cutover_review SET decision = decision || jsonb_build_object('visitDuration', jsonb_build_object('minMinutes', 60, 'maxMinutes', 30)) WHERE scope = 'MEMBER' ~ Invalid trip fact translation
            Incomplete member bounds ~ UPDATE trip_fact_cutover_review SET decision = decision || jsonb_build_object('visitDuration', jsonb_build_object('minMinutes', 30)) WHERE scope = 'MEMBER' ~ visit duration requires both minute bounds for MEMBER:101
            Non-integer bounds ~ UPDATE trip_fact_cutover_review SET decision = jsonb_set(decision, '{visitDuration,minMinutes}', to_jsonb(45.5)) WHERE scope = 'CURRENT' AND item_id = 1 ~ Invalid trip fact translation
            Incomplete calendar ~ UPDATE trip_fact_cutover_review SET decision = decision || jsonb_build_object('workingHours', jsonb_build_object('week', '{}'::jsonb, 'season', null, 'exceptions', '{}'::jsonb)) WHERE scope = 'CURRENT' AND item_id = 1 ~ Invalid trip fact translation
            Non-object calendar ~ UPDATE trip_fact_cutover_review SET decision = jsonb_set(decision, '{workingHours}', to_jsonb(42)) WHERE scope = 'CURRENT' AND item_id = 1 ~ Invalid trip fact translation for CURRENT:1
            Invalid seasonal date ~ UPDATE trip_fact_cutover_review SET decision = jsonb_set(decision, '{workingHours,season,effectiveFrom}', to_jsonb('2027-02-29'::text)) WHERE scope = 'CURRENT' AND item_id = 1 ~ Invalid trip fact translation
            Admission after an overnight closing ~ UPDATE trip_fact_cutover_review SET decision = jsonb_set(decision, '{workingHours,week,FRIDAY,periods,0,lastAdmission}', to_jsonb('03:00'::text)) WHERE scope = 'CURRENT' AND item_id = 1 ~ Invalid trip fact translation
            """)
    void rejectsTheWholeCutoverWhenTheReviewIsNotApplicable(String scenario, String invalidate, String reason)
            throws Exception {
        saveLegacyHostAndMember("By appointment", "Allow extra time");
        stageReview();
        approve("CURRENT", 1, WorkingHoursFixtures.nightMuseum(), new VisitDurationDTO(45, 60));
        jdbc.update(invalidate);
        var before = savedTripState();

        assertThatThrownBy(this::migrate).hasStackTraceContaining(reason);

        assertThat(savedTripState()).isEqualTo(before);
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM databasechangelog WHERE id = '0036-switch-reviewed-trip-facts'
                """, Integer.class)).isZero();
    }

    @Test
    void switchesBothFactsAndIndependentBaselinesWithoutChangingSavedItineraryOrVersions() throws Exception {
        saveLegacyHostAndMember("By appointment", "Allow extra time");
        stageReview();
        approve("CURRENT", 1, WorkingHoursFixtures.nightMuseum(), new VisitDurationDTO(45, 60));
        approve("CURRENT", 2, WorkingHoursFixtures.dailyRequest("11:00", "12:00").workingHours(), new VisitDurationDTO(15, 20));
        approve("HOST", 100, null, null);
        approve("MEMBER", 101, WorkingHoursFixtures.dailyRequest("01:00", "03:00").workingHours(), new VisitDurationDTO(15, 30));
        jdbc.update("""
                UPDATE trip_fact_cutover_review SET decision = decision ||
                    jsonb_build_object('noteAppend', jsonb_build_object('approved', true, 'text', 'Use east door'))
                WHERE scope = 'CURRENT' AND item_id = 1
                """);
        var itinerary = jdbc.queryForObject("SELECT to_jsonb(i)::text FROM itinerary i WHERE trip_id = 1", String.class);
        var timing = jdbc.queryForObject("""
                SELECT (to_jsonb(e) - 'watched_source_baseline')::text FROM itinerary_entry e WHERE id = 100
                """, String.class);
        var membership = jdbc.queryForObject("""
                SELECT (to_jsonb(m) - 'watched_source_baseline')::text FROM itinerary_grouped_attraction m WHERE id = 101
                """, String.class);
        var versions = jdbc.queryForList("SELECT watched_source_versions::text FROM trip_attraction ORDER BY id", String.class);
        var baselineVersions = baselineVersions();

        migrate();

        assertThat(jdbc.queryForList("""
                SELECT column_name FROM information_schema.columns WHERE table_name = 'trip_attraction'
                """, String.class)).doesNotContain("working_hours", "visit_time");
        assertThat(jdbc.queryForObject("SELECT to_jsonb(i)::text FROM itinerary i WHERE trip_id = 1", String.class))
                .isEqualTo(itinerary);
        assertThat(jdbc.queryForObject("""
                SELECT (to_jsonb(e) - 'watched_source_baseline')::text FROM itinerary_entry e WHERE id = 100
                """, String.class)).isEqualTo(timing);
        assertThat(jdbc.queryForObject("""
                SELECT (to_jsonb(m) - 'watched_source_baseline')::text FROM itinerary_grouped_attraction m WHERE id = 101
                """, String.class)).isEqualTo(membership);
        assertThat(jdbc.queryForList("SELECT watched_source_versions::text FROM trip_attraction ORDER BY id", String.class))
                .isEqualTo(versions);
        assertThat(baselineVersions()).isEqualTo(baselineVersions);
        assertThat(jdbc.queryForMap("""
                SELECT working_hours_calendar #>> '{exceptions,2027-07-02,state}' AS exception,
                    visit_duration_min_minutes AS min, visit_duration_max_minutes AS max, note
                FROM trip_attraction WHERE id = 1
                """)).containsExactlyInAnyOrderEntriesOf(Map.of(
                "exception", "CLOSED", "min", 45, "max", 60, "note", "Current trip note\n\nUse east door"));
        assertThat(jdbc.queryForMap("""
                SELECT watched_source_baseline #>> '{labels,WORKING_HOURS}' AS old_hours,
                    watched_source_baseline #>> '{labels,VISIT_DURATION}' AS old_duration,
                    watched_source_baseline #>> '{values,TRIP_NOTE}' AS note
                FROM itinerary_entry WHERE id = 100
                """)).containsExactlyInAnyOrderEntriesOf(Map.of(
                "old_hours", "By appointment", "old_duration", "Allow extra time",
                "note", "Original trip note"));
        assertThat(jdbc.queryForMap("""
                SELECT (m.watched_source_baseline #>> '{values,WORKING_HOURS}')::jsonb
                        #>> '{week,MONDAY,periods,0,opens}' AS baseline_open,
                    m.watched_source_baseline #>> '{values,VISIT_DURATION}' AS baseline_duration,
                    s.snapshot #>> '{values,VISIT_DURATION}' AS current_duration
                FROM itinerary_grouped_attraction m
                JOIN trip_attraction_watched_source s USING (trip_id, attraction_id)
                WHERE m.id = 101
                """)).containsExactlyInAnyOrderEntriesOf(Map.of(
                "baseline_open", "01:00", "baseline_duration", "minutes:15:30", "current_duration", "minutes:15:20"));
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM trip_attraction WHERE trip_id = 2 AND working_hours_calendar IS NULL
                    AND visit_duration_min_minutes IS NULL AND note IS NULL
                """, Integer.class)).isEqualTo(1);

        jdbc.update("UPDATE trip_attraction SET visit_duration_max_minutes = 75 WHERE id = 1");
        var afterEdit = savedTripState();
        migrate();
        assertThat(savedTripState()).isEqualTo(afterEdit);
        assertThat(jdbc.queryForObject("""
                SELECT snapshot #>> '{values,VISIT_DURATION}' FROM trip_attraction_watched_source
                WHERE trip_attraction_id = 1
                """, String.class)).isEqualTo("minutes:45:75");
    }

    @Test
    void editsAndChecksAReopenedTripAfterTheReviewedSwitch() throws Exception {
        jdbc.update("""
                UPDATE trip SET trip_start_date = '2027-06-26', trip_end_date = '2027-07-06' WHERE id = 1;
                INSERT INTO itinerary(trip_id, time_zone) VALUES (1, 'Europe/Rome');
                INSERT INTO itinerary_day(trip_id, date)
                SELECT 1, '2027-06-26'::date + offset_days FROM generate_series(0, 10) AS offset_days;
                UPDATE trip_attraction SET working_hours = 'Ask at the entrance', visit_time = '45-60 min'
                    WHERE id = 1;
                INSERT INTO itinerary_entry(id, trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (100, 1, '2027-06-26', 1, 1, 'Europe/Rome', '00:45', 30, false);
                UPDATE trip_attraction SET working_hours = 'Summer openings' WHERE id = 1;
                UPDATE trip_attraction SET working_hours = '00:45-01:30', visit_time = '5 min' WHERE id = 2;
                UPDATE trip_attraction SET visit_time = '25 min' WHERE id = 3;
                """);
        stageReview();
        var calendar = WorkingHoursFixtures.nightMuseum();
        var reviewedWeek = new EnumMap<>(calendar.week());
        var tuesday = reviewedWeek.get(DayOfWeek.TUESDAY).periods();
        reviewedWeek.put(DayOfWeek.TUESDAY, new WorkingDayDTO(null, List.of(tuesday.get(1), tuesday.get(0), tuesday.get(1))));
        reviewedWeek.put(DayOfWeek.THURSDAY, new WorkingDayDTO(null, List.of(new OpeningPeriodDTO("09:00", "00:00", null, null))));
        reviewedWeek.put(DayOfWeek.SUNDAY, new WorkingDayDTO(null, List.of(new OpeningPeriodDTO("00:00", "24:00", null, null))));
        approve("CURRENT", 1, new WorkingHoursDTO(reviewedWeek, calendar.season(), calendar.exceptions()), new VisitDurationDTO(45, 60));
        approve("CURRENT", 2, WorkingHoursFixtures.dailyRequest("00:45", "01:30").workingHours(), new VisitDurationDTO(5, 5));
        approve("CURRENT", 3, null, new VisitDurationDTO(25, 25));
        approve("HOST", 100, null, new VisitDurationDTO(45, 60));
        migrate();

        try (var context = new SpringApplicationBuilder(TripTroveApplication.class).run(
                "--server.address=127.0.0.1", "--server.port=0", "--spring.liquibase.enabled=true",
                "--spring.datasource.url=" + POSTGRES.getJdbcUrl(),
                "--spring.datasource.username=" + POSTGRES.getUsername(),
                "--spring.datasource.password=" + POSTGRES.getPassword())) {
            var mvc = MockMvcBuilders.webAppContextSetup((WebApplicationContext) context).build();
            var mapper = context.getBean(ObjectMapper.class);
            var itinerary = "/trips/1/itinerary";
            var saturday = LocalDate.of(2027, 6, 26);
            var nextSaturday = saturday.plusDays(7);
            var opened = mvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-06-26T01:15+02:00"))
                    .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").value("Ask at the entrance"))
                    .andReturn().getResponse().getContentAsString();
            var firstCheck = new CheckItineraryRequest(mapper.readTree(opened).path("checkContext").stringValue());
            mvc.perform(planningWrite(post(itinerary + "/check"), firstCheck, mapper)).andExpect(status().isNoContent());

            var update = new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(45, 75));
            mvc.perform(planningWrite(put("/trips/1/attractions/1/visit-time"), update, mapper))
                    .andExpect(status().isNoContent());
            mvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.changeNotices[0].sourceChanges.length()").value(1))
                    .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].field").value("VISIT_DURATION"));
            mvc.perform(planningWrite(post(itinerary + "/attractions"),
                            new ScheduleAttractionRequest(3L, saturday.plusDays(1), "10:00", null, null), mapper))
                    .andExpect(status().isNoContent());
            mvc.perform(planningWrite(post(itinerary + "/entries/100/grouped-attractions"),
                            new JoinItineraryAttractionRequest(2L, null, null, null), mapper))
                    .andExpect(status().isNoContent());
            mvc.perform(planningWrite(post(itinerary + "/days/{date}/move", saturday),
                            new MoveItineraryDayRequest(nextSaturday), mapper))
                    .andExpect(status().isNoContent());
            mvc.perform(planningWrite(put("/trips/1/range"),
                            new UpdateTripRangeRequest(saturday, LocalDate.of(2027, 7, 8)), mapper))
                    .andExpect(status().isNoContent());

            var saved = mvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-06-27T10:25+02:00"))
                    .andExpect(jsonPath("$.days[7].entries[0].timing.start").value("2027-07-03T00:45+02:00"))
                    .andExpect(jsonPath("$.days[7].entries[0].timing.end").value("2027-07-03T01:20+02:00"))
                    .andExpect(jsonPath("$.days[7].entries[0].visitDuration.maxMinutes").value(75))
                    .andExpect(jsonPath("$.days[7].entries[0].workingHours.exceptions['2027-07-02'].state").value("CLOSED"))
                    .andExpect(jsonPath("$.days[7].entries[0].groupedAttractions[0].contributionMinutes").value(5))
                    .andExpect(jsonPath("$.days[12].date").value("2027-07-08"))
                    .andReturn().getResponse().getContentAsString();
            var check = new CheckItineraryRequest(mapper.readTree(saved).path("checkContext").stringValue());
            mvc.perform(planningWrite(post(itinerary + "/check"), check, mapper)).andExpect(status().isNoContent());
            mvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                    .andExpect(jsonPath("$.days[7].entries[0].entryId").value(100))
                    .andExpect(jsonPath("$.changeNotices").isEmpty());
        }
    }

    private static MockHttpServletRequestBuilder planningWrite(MockHttpServletRequestBuilder request, Object payload,
                                                               ObjectMapper mapper) {
        return request.header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(payload));
    }

    private void saveLegacyHostAndMember(String hostHours, String hostDuration) {
        jdbc.update("""
                UPDATE trip_attraction SET working_hours = ?, visit_time = ?, note = 'Original trip note' WHERE id = 1
                """, hostHours, hostDuration);
        jdbc.update("""
                INSERT INTO itinerary(trip_id, time_zone, last_checked_at)
                VALUES (1, 'Europe/Rome', '2027-10-25T10:00:00Z');
                INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2027-10-31');
                UPDATE trip_attraction SET working_hours = '01:00-03:00', visit_time = '15-30 min' WHERE id = 2;
                INSERT INTO itinerary_entry(id, trip_id, date, attraction_id, path_position, zone_id,
                    start_time, second_start_occurrence, planned_minutes, fixed_start,
                    included_in_last_check, planned_length_changed_since_check)
                VALUES (100, 1, '2027-10-31', 1, 1, 'Europe/Rome', '02:30', true, 50, true, true, true);
                INSERT INTO itinerary_grouped_attraction(id, trip_id, attraction_id, host_entry_id,
                    member_position, contribution_minutes, included_in_last_check)
                VALUES (101, 1, 2, 100, 1, 15, true);
                UPDATE trip_attraction SET working_hours = '09:00-17:00', visit_time = '45-60 min',
                    note = 'Current trip note' WHERE id = 1;
                UPDATE trip_attraction SET working_hours = '11:00-12:00', visit_time = '15-20 min' WHERE id = 2;
                """);
    }

    private void stageReview() throws Exception {
        var inventory = new ClassPathResource(CUTOVER).getContentAsString(UTF_8).lines()
                .dropWhile(line -> !line.equals("-- BEGIN REVIEW INVENTORY"))
                .skip(1)
                .takeWhile(line -> !line.equals("-- END REVIEW INVENTORY"))
                .collect(Collectors.joining("\n"));
        assertThat(inventory).startsWith("SELECT");
        jdbc.execute("CREATE TABLE trip_fact_cutover_review AS " + inventory);
        jdbc.update("""
                UPDATE trip_fact_cutover_review SET decision = jsonb_build_object(
                    'workingHoursApproved', true, 'workingHours', null, 'visitDurationApproved', true, 'visitDuration', null)
                """);
    }

    private void approve(String scope, int id, WorkingHoursDTO hours, VisitDurationDTO duration) {
        var decision = JSON.createObjectNode().put("workingHoursApproved", true).put("visitDurationApproved", true);
        decision.set("workingHours", JSON.valueToTree(hours));
        decision.set("visitDuration", JSON.valueToTree(duration));
        jdbc.update("UPDATE trip_fact_cutover_review SET decision = ?::jsonb WHERE scope = ? AND item_id = ?",
                decision.toString(), scope, id);
    }

    private String savedTripState() {
        return jdbc.queryForObject("""
                SELECT jsonb_build_array(
                    (SELECT jsonb_agg(item ORDER BY id) FROM trip_attraction item),
                    (SELECT jsonb_agg(plan ORDER BY trip_id) FROM itinerary plan),
                    (SELECT jsonb_agg(entry ORDER BY id) FROM itinerary_entry entry),
                    (SELECT jsonb_agg(member ORDER BY id) FROM itinerary_grouped_attraction member)
                )::text
                """, String.class);
    }

    private String baselineVersions() {
        return jdbc.queryForObject("""
                SELECT jsonb_build_array(
                    (SELECT watched_source_baseline -> 'versions' FROM itinerary_entry WHERE id = 100),
                    (SELECT watched_source_baseline -> 'versions' FROM itinerary_grouped_attraction WHERE id = 101)
                )::text
                """, String.class);
    }

    private void migrate() throws Exception {
        try (var liquibase = openChangelog()) {
            liquibase.update(new Contexts(), new LabelExpression());
        }
    }

    private Liquibase openChangelog() throws Exception {
        var database = DatabaseFactory.getInstance()
                .findCorrectDatabaseImplementation(new JdbcConnection(source.getConnection()));
        return new Liquibase(CHANGELOG, new SpringResourceAccessor(new DefaultResourceLoader()), database);
    }
}
