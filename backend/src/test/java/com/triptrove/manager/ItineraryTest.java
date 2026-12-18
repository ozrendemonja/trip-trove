package com.triptrove.manager;

import com.jayway.jsonpath.JsonPath;
import com.triptrove.manager.application.dto.AddItineraryItemRequest;
import com.triptrove.manager.application.dto.CheckItineraryRequest;
import com.triptrove.manager.application.dto.ItineraryItemFields;
import com.triptrove.manager.application.dto.MoveAttractionOnBoardRequest;
import com.triptrove.manager.application.dto.MoveItineraryDayRequest;
import com.triptrove.manager.application.dto.MoveItineraryEntryRequest;
import com.triptrove.manager.application.dto.SaveTripRequest;
import com.triptrove.manager.application.dto.ScheduleAttractionRequest;
import com.triptrove.manager.application.dto.TransportItemFields;
import com.triptrove.manager.application.dto.TransportRouteDTO;
import com.triptrove.manager.application.dto.TripAttractionGroupDTO;
import com.triptrove.manager.application.dto.UpdateItineraryDayNoteRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryFixedStartRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryStartRequest;
import com.triptrove.manager.application.dto.UpdateItineraryTransferRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionMustVisitRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionNoteRequest;
import com.triptrove.manager.application.dto.UpdateTripRangeRequest;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.TransferMode;
import com.triptrove.manager.domain.model.TransportMode;
import com.triptrove.manager.domain.model.TripRangeIntent;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.emptyOrNullString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Transactional
@AutoConfigureMockMvc
class ItineraryTest extends AbstractIntegrationTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JsonMapper mapper;

    @ParameterizedTest
    @MethodSource("newTrips")
    void aNewTripHasOneItineraryDayPerInclusiveDate(String from, String to, List<String> dates) throws Exception {
        var trip = createTrip("Winter trip", from, to);

        mockMvc.perform(get(trip + "/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[*].date", contains(dates.toArray(String[]::new))))
                .andExpect(jsonPath("$.timeZone").doesNotExist())
                .andExpect(jsonPath("$.lastCheckedAt").doesNotExist())
                .andExpect(jsonPath("$.unscheduledAttractions").isEmpty());
    }

    private static Stream<Arguments> newTrips() {
        return Stream.of(
                Arguments.of("2028-02-28", "2028-03-01", List.of("2028-02-28", "2028-02-29", "2028-03-01")),
                Arguments.of("2028-02-29", "2028-02-29", List.of("2028-02-29"))
        );
    }

    @Test
    void readingAnItineraryReturnsItsStoredMetadata() throws Exception {
        var trip = createTrip("Checked itinerary", "2028-02-01", "2028-02-02");
        var tripId = Long.parseLong(trip.substring(trip.lastIndexOf('/') + 1));
        entityManager.createNativeQuery("""
                UPDATE itinerary SET time_zone = 'Europe/Belgrade', last_checked_at = '2028-01-30T09:00:00Z'
                WHERE trip_id = :tripId
                """).setParameter("tripId", tripId).executeUpdate();

        mockMvc.perform(get(trip + "/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tripId").value(tripId))
                .andExpect(jsonPath("$.timeZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.initialZone").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.lastCheckedAt").value("2028-01-30T09:00:00Z"));
    }

    @Test
    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    void anExplicitCheckCanRecordAnEmptyItinerary() throws Exception {
        var trip = createTrip("Checking an empty itinerary", "2028-02-01", "2028-02-01");
        var itinerary = trip + "/itinerary";
        try {
            var displayed = mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                    .andExpect(jsonPath("$.lastCheckedAt").doesNotExist())
                    .andReturn().getResponse().getContentAsString();

            submitCheck(itinerary, JsonPath.read(displayed, "$.checkContext"))
                    .andExpect(status().isNoContent())
                    .andExpect(header().string(HttpHeaders.LOCATION, itinerary))
                    .andExpect(content().string(""));

            mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                    .andExpect(jsonPath("$.lastCheckedAt").value(not(emptyOrNullString())))
                    .andExpect(jsonPath("$.days[0].entries").isEmpty())
                    .andExpect(jsonPath("$.timeZone").doesNotExist())
                    .andExpect(jsonPath("$.changeNotices").isEmpty());
        } finally {
            mockMvc.perform(delete(trip).header("x-api-version", "1")).andExpect(status().isNoContent());
        }
    }

    @Test
    void aDayNoteIsAnUntimedReminderAndDoesNotAffectChecks() throws Exception {
        var trip = createTrip("Notes only", "2028-02-01", "2028-02-02");
        var itinerary = trip + "/itinerary";
        var dayNote = itinerary + "/days/2028-02-02/note";
        var note = "  Bring the tickets\nMeet by the gate.  ";
        var empty = mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[1].note").doesNotExist())
                .andReturn().getResponse().getContentAsString();

        saveNote(dayNote, new UpdateItineraryDayNoteRequest(note))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, itinerary))
                .andExpect(content().string(""));
        mockMvc.perform(get(trip).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasItineraryEntries").value(false))
                .andExpect(jsonPath("$.hasItineraryDayNotes").value(true));

        mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.days[0].note").doesNotExist())
                .andExpect(jsonPath("$.days[1].note").value(note))
                .andExpect(jsonPath("$.days[*].entries[*]").isEmpty())
                .andExpect(jsonPath("$.changeNotices").isEmpty());
        submitCheck(itinerary, JsonPath.read(empty, "$.checkContext")).andExpect(status().isNoContent());

        var checked = mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.days[1].note").value(note))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andReturn().getResponse().getContentAsString();
        String checkedContext = JsonPath.read(checked, "$.checkContext");

        var edited = "Bring the tickets and ID.";
        saveNote(dayNote, new UpdateItineraryDayNoteRequest(edited)).andExpect(status().isNoContent());
        mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.days[1].note").value(edited))
                .andExpect(jsonPath("$.checkContext").value(checkedContext))
                .andExpect(jsonPath("$.changeNotices").isEmpty());

        saveNote(dayNote, new UpdateItineraryDayNoteRequest("")).andExpect(status().isNoContent());
        mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.days[1].note").doesNotExist())
                .andExpect(jsonPath("$.checkContext").value(checkedContext))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
        mockMvc.perform(get(trip).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasItineraryDayNotes").value(false));
    }

    private ResultActions saveNote(String path, Object request) throws Exception {
        return mockMvc.perform(put(path).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(request)));
    }

    @Test
    void movingAnAttractionShowsItsCurrentTripNoteAndLeavesTheDayNoteOnItsDate() throws Exception {
        seedItineraryWithBoard(2);
        var itinerary = "/trips/1/itinerary";
        var tripNote = "/trips/1/attractions/1/note";
        saveNote(tripNote, new UpdateTripAttractionNoteRequest("Use the side entrance"))
                .andExpect(status().isNoContent());
        saveNote(itinerary + "/days/2026-09-01/note", new UpdateItineraryDayNoteRequest("Collect the tickets"))
                .andExpect(status().isNoContent());
        mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unscheduledAttractions[0].tripNote").value("Use the side entrance"));

        schedule(new ScheduleAttractionRequest(1L, LocalDate.of(2026, 9, 1), "09:00", "Europe/Belgrade", null))
                .andExpect(status().isNoContent());
        var initial = mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].entries[0].tripNote").value("Use the side entrance"))
                .andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(initial, "$.checkContext")).andExpect(status().isNoContent());
        entityManager.clear();

        int entryId = JsonPath.read(initial, "$.days[0].entries[0].entryId");
        var position = new MoveItineraryEntryRequest(LocalDate.of(2026, 9, 2), null, null);
        mockMvc.perform(put(itinerary + "/entries/{id}/position", entryId).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(position)))
                .andExpect(status().isNoContent());
        var moved = mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].note").value("Collect the tickets"))
                .andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].note").doesNotExist())
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(entryId))
                .andExpect(jsonPath("$.days[1].entries[0].tripNote").value("Use the side entrance"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_MOVED")))
                .andReturn().getResponse().getContentAsString();

        saveNote(tripNote, new UpdateTripAttractionNoteRequest("Use the main entrance"))
                .andExpect(status().isNoContent());
        submitCheck(itinerary, JsonPath.read(moved, "$.checkContext"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].note").value("Collect the tickets"))
                .andExpect(jsonPath("$.days[1].entries[0].tripNote").value("Use the main entrance"))
                .andExpect(jsonPath("$.changeNotices[*].entryId", contains(entryId)))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[*].field", contains("TRIP_NOTE")));
    }

    @Test
    void dayNotesAcceptTheExactLimitAndRejectAnOverlongReplacement() throws Exception {
        var itinerary = createTrip("Day note", "2026-09-01", "2026-09-01") + "/itinerary";
        var path = itinerary + "/days/2026-09-01/note";
        var maximum = "x".repeat(1999) + "\n";

        saveNote(path, new UpdateItineraryDayNoteRequest(maximum)).andExpect(status().isNoContent());
        saveNote(path, new UpdateItineraryDayNoteRequest("y" + maximum))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("{note = Day note may not be longer than 2000 characters}"));
        mockMvc.perform(get(itinerary).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].note").value(maximum))
                .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void checkingAnUnknownItineraryReturnsNotFound() throws Exception {
        submitCheck("/trips/9223372036854775807/itinerary", "unavailable")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("OBJECT_NOT_FOUND"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The requested resource '9223372036854775807' could not be found. Please refresh and try again."));
    }

    @Test
    void additionsAreGroupedByEntryAfterACheckAndAcknowledgedByTheNextCheck() throws Exception {
        seedItineraryWithBoard(4);
        entityManager.createNativeQuery("""
                UPDATE attraction SET name = 'Museum' WHERE id = 2;
                UPDATE attraction SET name = 'Garden' WHERE id = 3;
                """).executeUpdate();

        schedule(new ScheduleAttractionRequest(
                1L, LocalDate.of(2026, 9, 1), "09:00", "Europe/Belgrade", null))
                .andExpect(status().isNoContent());
        var displayed = mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andReturn().getResponse().getContentAsString();

        submitCheck("/trips/1/itinerary", JsonPath.read(displayed, "$.checkContext")).andExpect(status().isNoContent());
        var checked = mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andReturn().getResponse().getContentAsString();
        String checkTime = JsonPath.read(checked, "$.lastCheckedAt");

        schedule(new ScheduleAttractionRequest(
                2L, LocalDate.of(2026, 9, 2), "10:00", null, null))
                .andExpect(status().isNoContent());
        schedule(new ScheduleAttractionRequest(
                3L, LocalDate.of(2026, 9, 1), "15:00", null, null))
                .andExpect(status().isNoContent());
        schedule(new ScheduleAttractionRequest(
                2L, LocalDate.of(2026, 9, 1), "11:00", null, null))
                .andExpect(status().isBadRequest());
        schedule(new ScheduleAttractionRequest(
                4L, LocalDate.of(2026, 9, 2), "10:15", null, null))
                .andExpect(status().isBadRequest());

        entityManager.clear();
        var changed = mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.lastCheckedAt").value(checkTime))
                .andExpect(jsonPath("$.changeNotices[*].subject", contains("Garden", "Museum")))
                .andExpect(jsonPath("$.changeNotices[*].date", contains("2026-09-01", "2026-09-02")))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ATTRACTION_ADDED")))
                .andExpect(jsonPath("$.changeNotices[1].reasons", contains("ATTRACTION_ADDED")))
                .andReturn().getResponse().getContentAsString();
        int museumEntryId = JsonPath.read(changed, "$.days[1].entries[0].entryId");
        int gardenEntryId = JsonPath.read(changed, "$.days[0].entries[1].entryId");
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changeNotices[*].entryId", contains(gardenEntryId, museumEntryId)));

        submitCheck("/trips/1/itinerary", JsonPath.read(changed, "$.checkContext")).andExpect(status().isNoContent());
        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.lastCheckedAt").value(not(checkTime)))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[*].attractionId", contains(1, 3)))
                .andExpect(jsonPath("$.days[1].entries[*].attractionId", contains(2)));
    }

    private ResultActions submitCheck(String itinerary, String context) throws Exception {
        return mockMvc.perform(post(itinerary + "/check").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(new CheckItineraryRequest(context))));
    }

    @Test
    void unscheduledAttractionsPreserveBoardOrderAndIncludeEligibleSubAttractions() throws Exception {
        seedItineraryWithBoard(9);
        entityManager.createNativeQuery("UPDATE city SET name = 'Zurich' WHERE id = 1").executeUpdate();
        entityManager.createNativeQuery("UPDATE city SET name = 'Athens' WHERE id = 2").executeUpdate();
        entityManager.createNativeQuery("""
                UPDATE attraction SET city_id = 1 WHERE id IN (3, 4, 6);
                UPDATE attraction SET city_id = 2 WHERE id IN (5, 7);
                UPDATE attraction SET name = 'Closed gate', permanently_closed_at = '2026-08-01' WHERE id = 1;
                UPDATE attraction SET name = 'Zurich zoo' WHERE id = 3;
                UPDATE attraction SET name = 'Arcade', main_attraction_id = 5 WHERE id = 4;
                UPDATE attraction SET name = 'Bistro', category = 'EATERY' WHERE id = 6;
                UPDATE attraction SET city_id = null WHERE id = 8;
                UPDATE trip_attraction SET attraction_group = 'EXCLUDED' WHERE id = 5;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY' WHERE id IN (6, 7, 8);
                UPDATE trip_attraction SET must_visit = false, visit_duration_min_minutes = 45, visit_duration_max_minutes = 60 WHERE id = 4;
                UPDATE trip_attraction SET status = 'VISITED' WHERE id = 7;
                UPDATE trip_attraction SET trip_id = 2 WHERE id = 9;
                """).executeUpdate();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[*].date", contains("2026-09-01", "2026-09-02")))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(3, 4, 2, 6, 7, 8)))
                .andExpect(jsonPath("$.unscheduledAttractions[*].place", contains(
                        "Zurich", "Zurich", "Athens", "Zurich", "Athens", "Keyset region 8")))
                .andExpect(jsonPath("$.unscheduledAttractions[1].name").value("Arcade"))
                .andExpect(jsonPath("$.unscheduledAttractions[1].attractionGroup").value("PRIMARY"))
                .andExpect(jsonPath("$.unscheduledAttractions[1].mustVisit").value(false))
                .andExpect(jsonPath("$.unscheduledAttractions[1].workingHours.week.MONDAY.periods[0]",
                        equalTo(Map.of("opens", "09:00", "closes", "17:00"))))
                .andExpect(jsonPath("$.unscheduledAttractions[1].visitDuration.minMinutes").value(45))
                .andExpect(jsonPath("$.unscheduledAttractions[1].visitDuration.maxMinutes").value(60))
                .andExpect(jsonPath("$.unscheduledAttractions[3].category").value("EATERY"))
                .andExpect(jsonPath("$.unscheduledAttractions[3].attractionGroup").value("SECONDARY"));
    }

    @Test
    void scheduledGroupedAndUnscheduledAttractionsShowWhereTheirInformationComesFrom() throws Exception {
        seedItineraryWithBoard(3);
        entityManager.createNativeQuery("""
                UPDATE information_provider SET name = 'Marko' WHERE id = 1;
                UPDATE information_provider SET name = 'Lonely Planet' WHERE id = 2;
                UPDATE information_provider SET name = 'Tripadvisor' WHERE id = 3;
                UPDATE itinerary SET time_zone = 'Europe/Belgrade' WHERE trip_id = 1;
                INSERT INTO itinerary_entry(trip_id, date, attraction_id, path_position, zone_id,
                    start_time, planned_minutes, fixed_start)
                VALUES (1, DATE '2026-09-01', 1, 1, 'Europe/Belgrade', TIME '09:00', 30, false);
                INSERT INTO itinerary_grouped_attraction(trip_id, attraction_id, host_entry_id, member_position,
                    contribution_minutes)
                SELECT 1, 2, id, 1, 10 FROM itinerary_entry WHERE trip_id = 1;
                """).executeUpdate();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].entries[0].attractionId").value(1))
                .andExpect(jsonPath("$.days[0].entries[0].infoFrom").value("Marko"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].attractionId").value(2))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].infoFrom").value("Lonely Planet"))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(3)))
                .andExpect(jsonPath("$.unscheduledAttractions[0].infoFrom").value("Tripadvisor"));
    }

    @Test
    void refreshingUnscheduledAttractionsReflectsSavedBoardMovesAndMustVisitChanges() throws Exception {
        seedItineraryWithBoard(4);
        entityManager.createNativeQuery("""
                UPDATE attraction SET city_id = 1 WHERE id IN (2, 3, 4);
                UPDATE trip_attraction SET attraction_group = 'SECONDARY' WHERE id IN (3, 4);
                UPDATE trip_attraction SET must_visit = false WHERE id IN (2, 3);
                """).executeUpdate();

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(1, 2, 3, 4)))
                .andExpect(jsonPath("$.unscheduledAttractions[2].attractionGroup").value("SECONDARY"))
                .andExpect(jsonPath("$.unscheduledAttractions[2].mustVisit").value(false));

        mockMvc.perform(put("/trips/1/board/attractions/3").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(
                                new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.PRIMARY, null, 1L))))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/trips/1/board/attractions/2").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(
                                new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.PRIMARY, null, 3L))))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/trips/1/attractions/3/must-visit").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateTripAttractionMustVisitRequest(true))))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 3, 1, 4)))
                .andExpect(jsonPath("$.unscheduledAttractions[1].attractionGroup").value("PRIMARY"))
                .andExpect(jsonPath("$.unscheduledAttractions[1].mustVisit").value(true));
    }

    @Test
    void movingTheContentsOfANoteOnlyDayLeavesTheTripDatesUnchanged() throws Exception {
        var itinerary = createTrip("June day move", "2027-06-16", "2027-06-18") + "/itinerary";
        saveNote(itinerary + "/days/2027-06-16/note", new UpdateItineraryDayNoteRequest("Bring the tickets."))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(before, "$.checkContext")).andExpect(status().isNoContent());
        var checked = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        int sourceDay = JsonPath.read(before, "$.days[0].id");
        int targetDay = JsonPath.read(before, "$.days[2].id");

        moveDay(itinerary, "2027-06-16", "2027-06-18")
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, itinerary))
                .andExpect(content().string(""));

        var changed = readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].date", contains("2027-06-16", "2027-06-17", "2027-06-18")))
                .andExpect(jsonPath("$.days[0].id").value(sourceDay))
                .andExpect(jsonPath("$.days[0].note").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[2].id").value(targetDay))
                .andExpect(jsonPath("$.days[2].note").value("Bring the tickets."))
                .andExpect(jsonPath("$.days[2].move.fromDate").value("2027-06-16"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("DAY_CONTENTS_MOVED")))
                .andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(checked, "$.checkContext")).andExpect(status().isConflict());
        submitCheck(itinerary, JsonPath.read(changed, "$.checkContext")).andExpect(status().isNoContent());
        readItinerary(itinerary).andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.days[2].move").doesNotHaveJsonPath());
    }

    @Test
    void consecutiveMovesKeepTheOriginAndReturningClearsTheMovedDayNotice() throws Exception {
        var itinerary = createTrip("June day moves", "2027-06-11", "2027-06-13") + "/itinerary";
        saveNote(itinerary + "/days/2027-06-11/note", new UpdateItineraryDayNoteRequest("Bring the tickets."))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(before, "$.checkContext")).andExpect(status().isNoContent());

        moveDay(itinerary, "2027-06-11", "2027-06-12").andExpect(status().isNoContent());
        moveDay(itinerary, "2027-06-12", "2027-06-13").andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].move.fromDate", contains("2027-06-11")))
                .andExpect(jsonPath("$.days[2].move.departedDates", contains("2027-06-11", "2027-06-12")));

        moveDay(itinerary, "2027-06-13", "2027-06-11").andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].move").isEmpty())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void swappingTwoDaysKeepsTheirEntriesAndNotesTogether() throws Exception {
        var itinerary = createTrip("June day swap", "2027-06-11", "2027-06-13") + "/itinerary";
        addOtherItem(itinerary, "First visit", "2027-06-11", "09:15", 45).andExpect(status().isNoContent());
        addOtherItem(itinerary, "Second visit", "2027-06-13", "16:30", 20).andExpect(status().isNoContent());
        saveNote(itinerary + "/days/2027-06-11/note", new UpdateItineraryDayNoteRequest("Friday note"))
                .andExpect(status().isNoContent());
        saveNote(itinerary + "/days/2027-06-13/note", new UpdateItineraryDayNoteRequest("Sunday note"))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        int firstEntry = JsonPath.read(before, "$.days[0].entries[0].entryId");
        int secondEntry = JsonPath.read(before, "$.days[2].entries[0].entryId");

        moveDay(itinerary, "2027-06-11", "2027-06-13").andExpect(status().isNoContent());

        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].move").isEmpty())
                .andExpect(jsonPath("$.days[0].note").value("Sunday note"))
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(secondEntry))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-06-11T16:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-06-11T16:50+02:00"))
                .andExpect(jsonPath("$.days[2].note").value("Friday note"))
                .andExpect(jsonPath("$.days[2].entries[0].entryId").value(firstEntry))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2027-06-13T09:15+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.end").value("2027-06-13T10:00+02:00"));

        var swapped = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(swapped, "$.checkContext")).andExpect(status().isNoContent());
        entityManager.clear();
        moveDay(itinerary, "2027-06-11", "2027-06-13").andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].move.fromDate", contains("2027-06-13", "2027-06-11")));
    }

    @Test
    void movedUnlockedStartsWaitForThePreviousDaysNightTrainAndUseGaps() throws Exception {
        var itinerary = nightTrainWithMorningPlans(false);
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(before, "$.checkContext")).andExpect(status().isNoContent());
        entityManager.clear();

        moveDay(itinerary, "2027-06-11", "2027-06-13").andExpect(status().isNoContent());

        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[2].entries[0].timing.end").value("2027-06-13T06:30+02:00"))
                .andExpect(jsonPath("$.days[3].entries[*].timing.start",
                        contains("2027-06-13T06:30+02:00", "2027-06-13T07:00+02:00", "2027-06-13T08:00+02:00")))
                .andExpect(jsonPath("$.days[3].move.clockChanges[*].name", contains("Collect keys", "Meet the host")))
                .andExpect(jsonPath("$.days[3].move.clockChanges[0].previousStart").value("2027-06-11T06:00+02:00"))
                .andExpect(jsonPath("$.days[3].move.clockChanges[0].start").value("2027-06-13T06:30+02:00"))
                .andExpect(jsonPath("$.days[3].move.clockChanges[*].afterEntry", contains("Milan \u2192 Rome", "Collect keys")));
    }

    @Test
    void aLockedStartCannotMoveIntoThePreviousDaysNightTrain() throws Exception {
        var itinerary = nightTrainWithMorningPlans(true);
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();

        moveDay(itinerary, "2027-06-11", "2027-06-13")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The move conflicts with the fixed start of Collect keys. Choose another position or day."))
                .andExpect(jsonPath("$.dayMovePreview.blocked").value(true));
        readItinerary(itinerary).andExpect(content().json(before));
    }

    @Test
    void anOvernightEntryCannotMoveIntoFollowingPlansOrBeyondTheTrip() throws Exception {
        var itinerary = nightTrainWithMorningPlans(false);
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();

        moveDay(itinerary, "2027-06-12", "2027-06-10")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The move conflicts with Collect keys. Choose another position or day."))
                .andExpect(jsonPath("$.dayMovePreview.blocked").value(true));
        moveDay(itinerary, "2027-06-12", "2027-06-14")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("Milan \u2192 Rome would end after the trip, which ends on 2027-06-14."))
                .andExpect(jsonPath("$.dayMovePreview.blocked").value(true));
        readItinerary(itinerary).andExpect(content().json(before));
    }

    @Test
    void movingToARomeClockGapIsBlockedWithoutSaving() throws Exception {
        var itinerary = createTrip("Spring in Rome", "2027-03-27", "2027-03-28") + "/itinerary";
        addItem(itinerary, new AddItineraryItemRequest(LocalDate.parse("2027-03-27"), null, "02:30", "Europe/Rome",
                ItineraryItemKind.OTHER, new ItineraryItemFields("Early start", BigDecimal.TEN, false, null), null))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();

        moveDay(itinerary, "2027-03-27", "2027-03-28")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("Early start at 02:30 does not occur in Europe/Rome on 2027-03-28. Edit the itinerary or choose different dates."))
                .andExpect(jsonPath("$.dayMovePreview.blocked").value(true));
        readItinerary(itinerary).andExpect(content().json(before));
    }

    @Test
    void movingToARepeatedRomeClockRequiresAnOccurrence() throws Exception {
        var itinerary = createTrip("Autumn in Rome", "2027-10-30", "2027-10-31") + "/itinerary";
        addItem(itinerary, new AddItineraryItemRequest(LocalDate.parse("2027-10-30"), null, "02:30", "Europe/Rome",
                ItineraryItemKind.OTHER, new ItineraryItemFields("Early start", BigDecimal.TEN, false, null), null))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        Number entry = JsonPath.read(before, "$.days[0].entries[0].entryId");

        moveDay(itinerary, "2027-10-30", "2027-10-31")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.dayMovePreview.confirmation").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.dayMovePreview.startChoices[0].clock").value("02:30"))
                .andExpect(jsonPath("$.dayMovePreview.startChoices[0].options[*].offset", contains("+02:00", "+01:00")));
        readItinerary(itinerary).andExpect(content().json(before));

        var target = LocalDate.parse("2027-10-31");
        var offsets = Map.of(entry.longValue(), "+01:00");
        var review = moveDay(itinerary, "2027-10-30", new MoveItineraryDayRequest(target, offsets, null, true))
                .andExpect(status().isConflict()).andReturn().getResponse().getContentAsString();
        String approval = JsonPath.read(review, "$.dayMovePreview.confirmation");
        readItinerary(itinerary).andExpect(content().json(before));
        saveNote(itinerary + "/days/2027-10-30/note", new UpdateItineraryDayNoteRequest("null"))
                .andExpect(status().isNoContent());
        var changed = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        var updatedReview = moveDay(itinerary, "2027-10-30", new MoveItineraryDayRequest(target, offsets, approval, false))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorMessage").value("Review the proposed day move before saving it."))
                .andExpect(jsonPath("$.dayMovePreview.confirmation").value(not(approval)))
                .andReturn().getResponse().getContentAsString();
        readItinerary(itinerary).andExpect(content().json(changed));

        String confirmation = JsonPath.read(updatedReview, "$.dayMovePreview.confirmation");
        moveDay(itinerary, "2027-10-30", new MoveItineraryDayRequest(target, offsets, confirmation, false))
                .andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(entry))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-10-31T02:30+01:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-10-31T02:40+01:00"))
                .andExpect(jsonPath("$.days[1].note").value("null"));
    }

    @Test
    void extendingAConfirmedItineraryAddsEmptyDatesWithoutMovingItsContents() throws Exception {
        var trip = createTrip("Summer itinerary", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Collect the keys", "2028-06-12", "09:15", 45)
                .andExpect(status().isNoContent());
        saveNote(itinerary + "/days/2028-06-12/note", new UpdateItineraryDayNoteRequest("Bring the booking reference."))
                .andExpect(status().isNoContent());
        var displayed = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(displayed, "$.checkContext")).andExpect(status().isNoContent());
        entityManager.clear();
        var checked = readItinerary(itinerary).andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andReturn().getResponse().getContentAsString();
        int keptDay = JsonPath.read(checked, "$.days[2].id");
        int keptEntry = JsonPath.read(checked, "$.days[2].entries[0].entryId");
        String oldContext = JsonPath.read(checked, "$.checkContext");

        saveRange(trip, new UpdateTripRangeRequest(LocalDate.parse("2028-06-10"), LocalDate.parse("2028-06-14")))
                .andExpect(status().isNoContent());
        readItinerary(itinerary).andExpect(content().json(checked));

        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-08"), LocalDate.parse("2028-06-16"));
        readRangeImpact(trip, range)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentFromDate").value("2028-06-10"))
                .andExpect(jsonPath("$.currentToDate").value("2028-06-14"))
                .andExpect(jsonPath("$.blockers").isEmpty());
        readItinerary(itinerary).andExpect(content().json(checked));

        saveRange(trip, range).andExpect(status().isNoContent()).andExpect(content().string(""));

        var changed = readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].date", contains("2028-06-08", "2028-06-09", "2028-06-10", "2028-06-11",
                        "2028-06-12", "2028-06-13", "2028-06-14", "2028-06-15", "2028-06-16")))
                .andExpect(jsonPath("$.days[*].note", contains("Bring the booking reference.")))
                .andExpect(jsonPath("$.days[*].entries[*].entryId", contains(keptEntry)))
                .andExpect(jsonPath("$.days[4].id").value(keptDay))
                .andExpect(jsonPath("$.days[4].entries[0].timing.start").value("2028-06-12T09:15+02:00"))
                .andExpect(jsonPath("$.days[4].entries[0].timing.end").value("2028-06-12T10:00+02:00"))
                .andExpect(jsonPath("$.timeZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("TRIP_DATES_CHANGED")))
                .andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, oldContext).andExpect(status().isConflict());
        submitCheck(itinerary, JsonPath.read(changed, "$.checkContext")).andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void shiftingAnUnlockedDayKeepsItsIdentityClocksAndFreeTime() throws Exception {
        var trip = createTrip("Shift the summer itinerary", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Collect the keys", "2028-06-10", "09:00", 60).andExpect(status().isNoContent());
        int firstEntry = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[0].entries[0].entryId");
        addOtherItem(itinerary, "Meet a friend", "2028-06-10", null, 60, (long) firstEntry)
                .andExpect(status().isNoContent());
        int secondEntry = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[0].entries[1].entryId");
        mockMvc.perform(put(itinerary + "/entries/" + secondEntry + "/start").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("11:00"))))
                .andExpect(status().isNoContent());
        saveNote(itinerary + "/days/2028-06-10/note", new UpdateItineraryDayNoteRequest("Bring the booking reference."))
                .andExpect(status().isNoContent());
        saveNote(itinerary + "/days/2028-06-11/note", new UpdateItineraryDayNoteRequest("Collect the tickets."))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(before, "$.checkContext")).andExpect(status().isNoContent());
        entityManager.clear();
        var saved = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        int dayId = JsonPath.read(saved, "$.days[0].id");
        List<Integer> ids = JsonPath.read(saved, "$.days[0].entries[*].entryId");

        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-12"), LocalDate.parse("2028-06-16"));
        var impact = readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.intent").value("SHIFT"))
                .andExpect(jsonPath("$.movedDays[0].fromDate").value("2028-06-10"))
                .andExpect(jsonPath("$.movedDays[0].toDate").value("2028-06-12"))
                .andExpect(jsonPath("$.blockers").isEmpty());
        readItinerary(itinerary).andExpect(content().json(saved));
        saveRange(trip, confirmedRange(range, impact)).andExpect(status().isNoContent()).andExpect(content().string(""));

        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].date", contains("2028-06-12", "2028-06-13", "2028-06-14",
                        "2028-06-15", "2028-06-16")))
                .andExpect(jsonPath("$.days[*].move.fromDate", contains("2028-06-10", "2028-06-11")))
                .andExpect(jsonPath("$.days[0].id").value(dayId))
                .andExpect(jsonPath("$.days[0].note").value("Bring the booking reference."))
                .andExpect(jsonPath("$.days[0].entries[*].entryId").value(ids))
                .andExpect(jsonPath("$.days[0].entries[*].fixedStart", contains(false, false)))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start",
                        contains("2028-06-12T09:00+02:00", "2028-06-12T11:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.end",
                        contains("2028-06-12T10:00+02:00", "2028-06-12T12:00+02:00")))
                .andExpect(jsonPath("$.timeZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void aMixedDateChangeDoesNotAssumeWhetherToMoveTheItinerary() throws Exception {
        var trip = createTrip("Choose how to change the dates", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Concert", "2028-06-10", "20:00", 60).andExpect(status().isNoContent());
        var saved = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-12"), LocalDate.parse("2028-06-18"));

        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.intentRequired").value(true))
                .andExpect(jsonPath("$.intent").doesNotExist())
                .andExpect(jsonPath("$.blockers").isEmpty());
        saveRange(trip, range).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Choose whether to shift the itinerary or keep the calendar dates."));
        readItinerary(itinerary).andExpect(content().json(saved));

        mockMvc.perform(rangeImpact(trip, range).param("intent", "KEEP_DATES")).andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[0].date").value("2028-06-10"))
                .andExpect(jsonPath("$.blockers[0].content").value("Concert"));
        var kept = new UpdateTripRangeRequest(range.fromDate(), range.toDate(), TripRangeIntent.KEEP_DATES, null, null, null);
        saveRange(trip, kept).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary entry \"Concert\" uses 2028-06-10. Keep that date or move or edit the entry first."));

        var shift = new UpdateTripRangeRequest(range.fromDate(), range.toDate(), TripRangeIntent.SHIFT, null, null, null);
        var impact = mockMvc.perform(rangeImpact(trip, range).param("intent", "SHIFT"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.blockers").isEmpty());
        saveRange(trip, confirmedRange(shift, impact)).andExpect(status().isNoContent());
        readItinerary(itinerary).andExpect(jsonPath("$.days[*].date", contains("2028-06-12", "2028-06-13",
                        "2028-06-14", "2028-06-15", "2028-06-16", "2028-06-17", "2028-06-18")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2028-06-12T20:00+02:00"))
                .andExpect(jsonPath("$.days[5].entries").isEmpty())
                .andExpect(jsonPath("$.days[6].entries").isEmpty());
    }

    @Test
    void shiftingAnEmptyItineraryKeepsItsDayIdentitiesAndDoesNotInventAZone() throws Exception {
        createTrip("Moving the trip", "2028-04-01", "2028-04-30");
        var trip = createTrip("Moving the trip", "2028-04-04", "2028-04-06");
        var original = mockMvc.perform(get(trip + "/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        int aprilFourthId = JsonPath.read(original, "$.days[0].id");

        var range = new UpdateTripRangeRequest(LocalDate.of(2028, 4, 3), LocalDate.of(2028, 4, 5));
        var impact = readRangeImpact(trip, range).andExpect(status().isOk());
        saveRange(trip, confirmedRange(range, impact)).andExpect(status().isNoContent());

        mockMvc.perform(get(trip + "/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[*].date", contains("2028-04-03", "2028-04-04", "2028-04-05")))
                .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.timeZone").doesNotExist())
                .andExpect(jsonPath("$.days[0].id").value(aprilFourthId));
        mockMvc.perform(get(trip).header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fromDate").value("2028-04-03"))
                .andExpect(jsonPath("$.toDate").value("2028-04-05"));
    }

    @Test
    void shorteningRefusesEveryChangeIfARemovedDateHasANoteOrAnEntry() throws Exception {
        var trip = createTrip("Dates with content", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-11"), LocalDate.parse("2028-06-13"));
        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers").isEmpty());

        saveNote(itinerary + "/days/2028-06-10/note", new UpdateItineraryDayNoteRequest("Return the keys."))
                .andExpect(status().isNoContent());
        addOtherItem(itinerary, "Collect luggage", "2028-06-14", "09:15", 10).andExpect(status().isNoContent());
        var displayed = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(displayed, "$.checkContext")).andExpect(status().isNoContent());
        var saved = readItinerary(itinerary).andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andReturn().getResponse().getContentAsString();

        saveRange(trip, range).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Those dates would remove the day note on 2028-06-10. Keep that date or clear its day note first."));
        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[*].date", contains("2028-06-10", "2028-06-14")))
                .andExpect(jsonPath("$.blockers[*].kind", contains("DAY_NOTE", "ENTRY")))
                .andExpect(jsonPath("$.blockers[*].content", contains("Return the keys.", "Collect luggage")));
        readItinerary(itinerary).andExpect(content().json(saved));
        mockMvc.perform(get(trip).header("x-api-version", "1"))
                .andExpect(jsonPath("$.fromDate").value("2028-06-10"))
                .andExpect(jsonPath("$.toDate").value("2028-06-14"));
    }

    @ParameterizedTest
    @CsvSource({"45, 2028-06-13T23:45+02:00", "60, 2028-06-14T00:00+02:00"})
    void shorteningAllowsRemovingEmptyDatesEvenIfARetainedEntryEndsExactlyAtMidnight(int minutes, String end)
            throws Exception {
        var trip = createTrip("Short summer trip", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Stargazing", "2028-06-13", "23:00", minutes).andExpect(status().isNoContent());
        var displayed = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        int keptId = JsonPath.read(displayed, "$.days[3].entries[0].entryId");
        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-11"), LocalDate.parse("2028-06-13"));

        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers").isEmpty());
        saveRange(trip, range).andExpect(status().isNoContent());

        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[*].date", contains("2028-06-11", "2028-06-12", "2028-06-13")))
                .andExpect(jsonPath("$.days[2].entries[0].entryId").value(keptId))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2028-06-13T23:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.end").value(end))
                .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"));
    }

    @Test
    void aMixedShiftCannotTrimThePopulatedLastMappedDate() throws Exception {
        var trip = createTrip("Map before trimming", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Concert", "2028-06-14", "20:00", 60).andExpect(status().isNoContent());
        var saved = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-12"), LocalDate.parse("2028-06-15"),
                TripRangeIntent.SHIFT, null, null, null);

        mockMvc.perform(rangeImpact(trip, range).param("intent", "SHIFT")).andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[0].date").value("2028-06-16"))
                .andExpect(jsonPath("$.blockers[0].content").value("Concert"));
        saveRange(trip, range).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary entry \"Concert\" uses 2028-06-16. Keep that date or move or edit the entry first."));
        readItinerary(itinerary).andExpect(content().json(saved));
    }

    @Test
    void aShiftBlocksANonexistentTargetClockWithoutChangingTheTrip() throws Exception {
        var trip = createTrip("Spring forward", "2027-03-27", "2027-03-27");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Concert", "2027-03-27", "02:30", 60).andExpect(status().isNoContent());
        var saved = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        var range = new UpdateTripRangeRequest(LocalDate.parse("2027-03-28"), LocalDate.parse("2027-03-28"));

        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.confirmation").doesNotExist())
                .andExpect(jsonPath("$.blockers[0].date").value("2027-03-28"))
                .andExpect(jsonPath("$.blockers[0].kind").value("CLOCK_GAP"))
                .andExpect(jsonPath("$.blockers[0].clock").value("02:30"))
                .andExpect(jsonPath("$.blockers[0].timeZone").value("Europe/Belgrade"));
        saveRange(trip, range).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Concert at 02:30 does not occur in Europe/Belgrade on 2027-03-28. Edit the itinerary or choose different dates."));
        readItinerary(itinerary).andExpect(content().json(saved));
    }

    @Test
    void aRepeatedClockNeedsAnExplicitOccurrenceEvenWhenItsStartIsUnlocked() throws Exception {
        var trip = createTrip("Fall back", "2027-10-30", "2027-10-30");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Concert", "2027-10-30", "02:30", 60).andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        submitCheck(itinerary, JsonPath.read(before, "$.checkContext")).andExpect(status().isNoContent());
        entityManager.clear();
        var saved = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        int entryId = JsonPath.read(saved, "$.days[0].entries[0].entryId");
        var range = new UpdateTripRangeRequest(LocalDate.parse("2027-10-31"), LocalDate.parse("2027-10-31"));

        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays[0].entries[0].startOffsets", contains("+02:00", "+01:00")))
                .andExpect(jsonPath("$.confirmation").doesNotExist());
        saveRange(trip, range).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Choose an occurrence for each repeated start before confirming the new dates."));
        readItinerary(itinerary).andExpect(content().json(saved));

        var choice = new UpdateTripRangeRequest(range.fromDate(), range.toDate(), null, null, List.of((long) entryId), null);
        var impact = mockMvc.perform(rangeImpact(trip, range).param("secondOccurrences", Integer.toString(entryId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays[0].entries[0].start").value("2027-10-31T02:30+01:00"))
                .andExpect(jsonPath("$.movedDays[0].entries[0].end").value("2027-10-31T03:30+01:00"));
        saveRange(trip, confirmedRange(choice, impact)).andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(entryId))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-10-31T02:30+01:00"))
                .andExpect(jsonPath("$.days[0].move.clockChanges[0].start").value("2027-10-31T02:30+01:00"))
                .andExpect(jsonPath("$.days[0].move.clockChanges[0].secondStartOccurrence").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(false));

        putEntryStart(itinerary, entryId, "03:50").andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[0].move.fromDate").value("2027-10-30"))
                .andExpect(jsonPath("$.days[0].move.clockChanges").isEmpty());
    }

    @Test
    void shiftingThroughSpringForwardConsumesFreeTimeBeforePushingAnUnlockedStart() throws Exception {
        var trip = createTrip("Keep the transfer", "2027-03-27", "2027-03-27");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Early concert", "2027-03-27", "01:45", 65).andExpect(status().isNoContent());
        int concert = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[0].entries[0].entryId");
        int meeting = addFollowingItemAt(itinerary, "Coffee", "2027-03-27", concert, "03:05");
        var transfer = new UpdateItineraryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(5), "Via the square");
        mockMvc.perform(put(itinerary + "/transfers/" + concert + "/" + meeting).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(transfer)))
                .andExpect(status().isNoContent());
        var range = new UpdateTripRangeRequest(LocalDate.parse("2027-03-28"), LocalDate.parse("2027-03-28"));

        var impact = readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays[0].entries[0].end").value("2027-03-28T03:50+02:00"))
                .andExpect(jsonPath("$.movedDays[0].entries[1].start").value("2027-03-28T03:55+02:00"));
        saveRange(trip, confirmedRange(range, impact)).andExpect(status().isNoContent());
        readItinerary(itinerary)
                .andExpect(jsonPath("$.days[0].entries[*].entryId", contains(concert, meeting)))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.toEntryId").value(meeting))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.note").value("Via the square"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-28T03:55+02:00"));
    }

    @ParameterizedTest
    @CsvSource({
            "01:45, 65, 03:05, true, FIXED_START, Shifting would push the fixed start of Coffee on 2027-03-28. Edit the itinerary or choose different dates.",
            "00:00, 1380, 23:15, false, START_OFF_DATE, Shifting would push Coffee off 2027-03-28. Edit the itinerary or choose different dates."
    })
    void shiftingCannotPushAFixedStartOrMoveAnEntryOffItsMappedDate(String firstClock, int firstMinutes,
            String nextClock, boolean fixed, String kind, String error) throws Exception {
        var trip = createTrip("Reject the whole shift", "2027-03-27", "2027-03-27");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "Early concert", "2027-03-27", firstClock, firstMinutes).andExpect(status().isNoContent());
        int first = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[0].entries[0].entryId");
        int second = addFollowingItemAt(itinerary, "Coffee", "2027-03-27", first, nextClock);
        mockMvc.perform(put(itinerary + "/entries/" + second + "/fixed-start").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryFixedStartRequest(fixed))))
                .andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        var range = new UpdateTripRangeRequest(LocalDate.parse("2027-03-28"), LocalDate.parse("2027-03-28"));

        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.confirmation").doesNotExist())
                .andExpect(jsonPath("$.blockers[0].kind").value(kind))
                .andExpect(jsonPath("$.blockers[0].content").value("Coffee"));
        saveRange(trip, range).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(error));
        readItinerary(itinerary).andExpect(content().json(before));
    }

    @Test
    void shiftingCannotExtendAnOccupiedIntervalBeyondTheTrip() throws Exception {
        var trip = createTrip("Keep complete intervals", "2027-03-27", "2027-03-27");
        var itinerary = trip + "/itinerary";
        addOtherItem(itinerary, "All-day event", "2027-03-27", "00:00", 1440).andExpect(status().isNoContent());
        var before = readItinerary(itinerary).andReturn().getResponse().getContentAsString();
        var range = new UpdateTripRangeRequest(LocalDate.parse("2027-03-28"), LocalDate.parse("2027-03-28"));

        readRangeImpact(trip, range).andExpect(status().isOk())
                .andExpect(jsonPath("$.confirmation").doesNotExist())
                .andExpect(jsonPath("$.blockers[0].kind").value("END_OUTSIDE_TRIP"));
        saveRange(trip, range).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "All-day event would end after the trip, which ends on 2027-03-28. Edit the itinerary or choose different dates."));
        readItinerary(itinerary).andExpect(content().json(before));
    }

    @Test
    void confirmationCannotApplyAChangedMapping() throws Exception {
        var trip = createTrip("Fresh date confirmation", "2028-06-10", "2028-06-14");
        var itinerary = trip + "/itinerary";
        var range = new UpdateTripRangeRequest(LocalDate.parse("2028-06-12"), LocalDate.parse("2028-06-16"));
        var reviewed = confirmedRange(range, readRangeImpact(trip, range).andExpect(status().isOk()));
        saveNote(itinerary + "/days/2028-06-10/note", new UpdateItineraryDayNoteRequest("Pack the tickets."))
                .andExpect(status().isNoContent());

        saveRange(trip, reviewed).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Review how the dates affect the itinerary before confirming again."));
        readItinerary(itinerary).andExpect(jsonPath("$.days[0].date").value("2028-06-10"))
                .andExpect(jsonPath("$.days[0].note").value("Pack the tickets."));
    }

    @Test
    void deletingTheTripRemovesItsItinerary() throws Exception {
        var trip = createTrip("Trip to delete", "2028-05-01", "2028-05-01");
        mockMvc.perform(get(trip + "/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk());

        mockMvc.perform(delete(trip).header("x-api-version", "1"))
                .andExpect(status().isNoContent());

        var id = trip.substring(trip.lastIndexOf('/') + 1);
        mockMvc.perform(get(trip + "/itinerary").header("x-api-version", "1"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("OBJECT_NOT_FOUND"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The requested resource '" + id + "' could not be found. Please refresh and try again."));
    }

    private String createTrip(String name, String from, String to) throws Exception {
        var request = new SaveTripRequest(name, LocalDate.parse(from), LocalDate.parse(to));
        return mockMvc.perform(post("/trips").header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);
    }

    private ResultActions addOtherItem(String itinerary, String name, String date, String clock, int minutes) throws Exception {
        return addOtherItem(itinerary, name, date, clock, minutes, null);
    }

    private ResultActions addOtherItem(String itinerary, String name, String date, String clock, int minutes, Long afterEntryId)
            throws Exception {
        var request = new AddItineraryItemRequest(LocalDate.parse(date), afterEntryId, clock, "Europe/Belgrade",
                ItineraryItemKind.OTHER, new ItineraryItemFields(name, BigDecimal.valueOf(minutes), false, null), null);
        return addItem(itinerary, request);
    }

    private ResultActions addItem(String itinerary, AddItineraryItemRequest request) throws Exception {
        return mockMvc.perform(post(itinerary + "/items").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private String nightTrainWithMorningPlans(boolean locked) throws Exception {
        var itinerary = createTrip("June night train", "2027-06-10", "2027-06-14") + "/itinerary";
        var source = LocalDate.parse("2027-06-11");
        addItem(itinerary, new AddItineraryItemRequest(source, null, "06:00", "Europe/Belgrade",
                ItineraryItemKind.OTHER, new ItineraryItemFields("Collect keys", BigDecimal.valueOf(30), locked, null), null))
                .andExpect(status().isNoContent());
        int first = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[1].entries[0].entryId");
        addOtherItem(itinerary, "Meet the host", source.toString(), null, 15, (long) first).andExpect(status().isNoContent());
        int second = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[1].entries[1].entryId");
        putEntryStart(itinerary, second, "06:40").andExpect(status().isNoContent());
        addOtherItem(itinerary, "Breakfast", source.toString(), null, 15, (long) second).andExpect(status().isNoContent());
        int third = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[1].entries[2].entryId");
        putEntryStart(itinerary, third, "08:00").andExpect(status().isNoContent());
        addItem(itinerary, new AddItineraryItemRequest(source.plusDays(1), null, "23:30", null,
                ItineraryItemKind.TRANSPORT, null, null, new TransportItemFields(
                        new TransportRouteDTO(TransportMode.TRAIN, "Milan", "Rome"), BigDecimal.valueOf(420), false, null)))
                .andExpect(status().isNoContent());
        return itinerary;
    }

    private ResultActions putEntryStart(String itinerary, int entry, String start) throws Exception {
        return mockMvc.perform(put(itinerary + "/entries/{entryId}/start", entry).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(new UpdateItineraryEntryStartRequest(start))));
    }

    private int addFollowingItemAt(String itinerary, String name, String date, int predecessor, String clock) throws Exception {
        addOtherItem(itinerary, name, date, null, 10, (long) predecessor).andExpect(status().isNoContent());
        int entry = JsonPath.read(readItinerary(itinerary).andReturn().getResponse().getContentAsString(),
                "$.days[0].entries[1].entryId");
        mockMvc.perform(put(itinerary + "/entries/" + entry + "/start").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryStartRequest(clock))))
                .andExpect(status().isNoContent());
        return entry;
    }

    private ResultActions readItinerary(String itinerary) throws Exception {
        return mockMvc.perform(get(itinerary).header("x-api-version", "1")).andExpect(status().isOk());
    }

    private ResultActions moveDay(String itinerary, String source, String target) throws Exception {
        return moveDay(itinerary, source, new MoveItineraryDayRequest(LocalDate.parse(target)));
    }

    private ResultActions moveDay(String itinerary, String source, MoveItineraryDayRequest request) throws Exception {
        return mockMvc.perform(post(itinerary + "/days/{date}/move", source).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(request)));
    }

    private ResultActions readRangeImpact(String trip, UpdateTripRangeRequest range) throws Exception {
        return mockMvc.perform(rangeImpact(trip, range));
    }

    private MockHttpServletRequestBuilder rangeImpact(String trip, UpdateTripRangeRequest range) {
        return get(trip + "/range/impact").header("x-api-version", "1")
                .param("fromDate", range.fromDate().toString()).param("toDate", range.toDate().toString());
    }

    private static UpdateTripRangeRequest confirmedRange(UpdateTripRangeRequest range, ResultActions impact)
            throws Exception {
        String confirmation = JsonPath.read(impact.andReturn().getResponse().getContentAsString(), "$.confirmation");
        return new UpdateTripRangeRequest(range.fromDate(), range.toDate(), range.intent(), range.firstOccurrences(),
                range.secondOccurrences(), confirmation);
    }

    private ResultActions saveRange(String trip, UpdateTripRangeRequest range) throws Exception {
        return mockMvc.perform(put(trip + "/range").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(range)));
    }

    private ResultActions schedule(ScheduleAttractionRequest request) throws Exception {
        return mockMvc.perform(post("/trips/1/itinerary/attractions").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private void seedItineraryWithBoard(int size) {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, size);
        entityManager.createNativeQuery("""
                UPDATE trip SET trip_end_date = DATE '2026-09-02' WHERE id = 1;
                INSERT INTO itinerary(trip_id) VALUES (1);
                INSERT INTO itinerary_day(trip_id, date) VALUES (1, '2026-09-01'), (1, '2026-09-02');
                """).executeUpdate();
    }
}
