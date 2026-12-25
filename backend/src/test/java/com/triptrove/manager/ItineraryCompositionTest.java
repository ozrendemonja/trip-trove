package com.triptrove.manager;

import com.jayway.jsonpath.JsonPath;
import com.triptrove.manager.application.dto.AddItineraryItemRequest;
import com.triptrove.manager.application.dto.AttractionCategoryDTO;
import com.triptrove.manager.application.dto.AttractionTypeDTO;
import com.triptrove.manager.application.dto.CheckItineraryRequest;
import com.triptrove.manager.application.dto.CreateItineraryStayRequest;
import com.triptrove.manager.application.dto.DateSpanDTO;
import com.triptrove.manager.application.dto.ExtractGroupedAttractionRequest;
import com.triptrove.manager.application.dto.GetItineraryResponse;
import com.triptrove.manager.application.dto.GetItineraryResponse.ChangeNotice.SourceChange;
import com.triptrove.manager.application.dto.ItineraryItemFields;
import com.triptrove.manager.application.dto.ItineraryRemovalRequest;
import com.triptrove.manager.application.dto.ItineraryStayFields;
import com.triptrove.manager.application.dto.ItineraryTransferDTO;
import com.triptrove.manager.application.dto.ItineraryTransferStepDTO;
import com.triptrove.manager.application.dto.JoinItineraryAttractionRequest;
import com.triptrove.manager.application.dto.LocationDTO;
import com.triptrove.manager.application.dto.MoveAttractionOnBoardRequest;
import com.triptrove.manager.application.dto.MoveItineraryDayRequest;
import com.triptrove.manager.application.dto.MoveItineraryEntryRequest;
import com.triptrove.manager.application.dto.OpeningPeriodDTO;
import com.triptrove.manager.application.dto.RemoveItineraryDayContentsRequest;
import com.triptrove.manager.application.dto.RemoveItineraryDayContentsRequest.EndingAlternative;
import com.triptrove.manager.application.dto.RemoveItineraryDayContentsRequest.EntryToRemove;
import com.triptrove.manager.application.dto.RemoveItineraryEntryRequest;
import com.triptrove.manager.application.dto.ReorderGroupedAttractionsRequest;
import com.triptrove.manager.application.dto.ScheduleAttractionRequest;
import com.triptrove.manager.application.dto.TransportItemFields;
import com.triptrove.manager.application.dto.TransportRouteDTO;
import com.triptrove.manager.application.dto.TripAttractionGroupDTO;
import com.triptrove.manager.application.dto.UpdateAttractionCategoryRequest;
import com.triptrove.manager.application.dto.UpdateAttractionDestinationRequest;
import com.triptrove.manager.application.dto.UpdateAttractionDetailRequest;
import com.triptrove.manager.application.dto.UpdateAttractionGroupRequest;
import com.triptrove.manager.application.dto.UpdateAttractionInformationProviderRequest;
import com.triptrove.manager.application.dto.UpdateAttractionLocationRequest;
import com.triptrove.manager.application.dto.UpdateAttractionPermanentlyClosedRequest;
import com.triptrove.manager.application.dto.UpdateAttractionTipRequest;
import com.triptrove.manager.application.dto.UpdateAttractionTraditionalRequest;
import com.triptrove.manager.application.dto.UpdateAttractionTypeRequest;
import com.triptrove.manager.application.dto.UpdateAttractionVisitPeriodRequest;
import com.triptrove.manager.application.dto.UpdateAttractionVisitRequest;
import com.triptrove.manager.application.dto.UpdateGroupedAttractionContributionRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryEndRequest;
import com.triptrove.manager.application.dto.UpdateItineraryDayNoteRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryFixedStartRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryPlannedLengthRequest;
import com.triptrove.manager.application.dto.UpdateItineraryEntryStartRequest;
import com.triptrove.manager.application.dto.UpdateItineraryBoundaryTransferRequest;
import com.triptrove.manager.application.dto.UpdateItineraryStayRequest;
import com.triptrove.manager.application.dto.UpdateItineraryTimeZoneRequest;
import com.triptrove.manager.application.dto.UpdateItineraryTransferRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionMustVisitRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionNoteRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionVisitTimeRequest;
import com.triptrove.manager.application.dto.UpdateTripAttractionWorkingHoursRequest;
import com.triptrove.manager.application.dto.WorkingDayDTO;
import com.triptrove.manager.application.dto.WorkingHoursDTO;
import com.triptrove.manager.application.dto.WorkingHoursSeasonDTO;
import com.triptrove.manager.application.dto.UpdateTripRangeRequest;
import com.triptrove.manager.application.dto.VisitDurationDTO;
import com.triptrove.manager.application.dto.error.ErrorResponse;
import com.triptrove.manager.domain.model.ItineraryItemKind;
import com.triptrove.manager.domain.model.TransferMode;
import com.triptrove.manager.domain.model.TransportMode;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import static com.triptrove.manager.domain.model.WatchedSourceChangeSummary.Field.*;
import static java.time.DayOfWeek.MONDAY;
import static java.time.DayOfWeek.TUESDAY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Transactional
class ItineraryCompositionTest extends AbstractIntegrationTest {
    private static final String ITINERARY = "/trips/1/itinerary";
    private static final LocalDate TODAY = LocalDate.parse("2027-03-29");
    private static final LocalDate TOMORROW = LocalDate.parse("2027-03-30");

    @Test
    void overlappingIfPassingByDraftBecomesAnAlternativeOnlyAfterConfirmation() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE attraction SET name = 'Colosseum' WHERE id = 1;
                UPDATE attraction SET name = 'Trevi Fountain' WHERE id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id = 2;
                """).executeUpdate();
        var colosseum = schedule(1, TODAY, "12:30");
        var before = saved().andReturn().getResponse().getContentAsString();
        var trevi = new ScheduleAttractionRequest(2L, TODAY, "12:40", null, null);

        postSchedule(trevi)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Confirm the new alternative path before saving."))
                .andExpect(jsonPath("$.alternativePreview.name").value("Trevi Fountain"))
                .andExpect(jsonPath("$.alternativePreview.timing.start").value("2027-03-29T12:40+02:00"))
                .andExpect(jsonPath("$.alternativePreview.approval").doesNotHaveJsonPath());
        postSchedule(trevi, zoneReviewHeader("another-preview"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.alternativePreview").exists());
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        postSchedule(trevi, zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Colosseum", "Trevi Fountain")))
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(colosseum))
                .andExpect(jsonPath("$.days[0].entries[0].alternativeId").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].alternativeOriginator").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T12:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T14:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].alternativeId").isNumber())
                .andExpect(jsonPath("$.days[0].entries[1].alternativeOriginator").value(true))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T12:40+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T13:10+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T12:40+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-29T13:10+02:00"))
                .andExpect(jsonPath("$.alternatives[0].split.entryId").value(colosseum))
                .andExpect(jsonPath("$.alternatives[0].split.position").value("DURING"))
                .andExpect(jsonPath("$.alternatives[0].reunionEntryId").doesNotHaveJsonPath());
    }

    @Test
    void boundaryTravelDerivesNewConnectionsWithoutChangingEitherPath() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction item SET visit_duration_min_minutes = lengths.duration,
                    visit_duration_max_minutes = lengths.duration
                FROM (VALUES (1, 50), (2, 110), (3, 45), (4, 120), (5, 110)) AS lengths(id, duration)
                WHERE item.attraction_id = lengths.id;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false WHERE attraction_id = 5;
                """).executeUpdate();
        var a = schedule(1, TODAY, "11:10");
        schedule(2, TODAY, "12:10");
        var c = schedule(3, TODAY, "14:15");
        var d = schedule(4, TODAY, "17:00");
        postSchedule(new ScheduleAttractionRequest(5L, TODAY, "12:10", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var initial = saved().andExpect(jsonPath("$.alternatives[0].split.entryId").value(a))
                .andExpect(jsonPath("$.alternatives[0].split.position").value("AFTER"))
                .andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(c))
                .andReturn().getResponse().getContentAsString();
        Number f = JsonPath.read(initial, "$.days[0].entries[4].entryId");
        Number alternative = JsonPath.read(initial, "$.alternatives[0].alternativeId");
        var incoming = ITINERARY + "/alternatives/" + alternative + "/transfers/INCOMING";
        putFact(incoming, new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(20), null, null));
        saved().andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T11:50+02:00"))
                .andExpect(jsonPath("$.alternatives[0].split.entryId").value(a))
                .andExpect(jsonPath("$.alternatives[0].split.position").value("DURING"));
        putFact(incoming, new UpdateItineraryBoundaryTransferRequest(TransferMode.BUS, BigDecimal.valueOf(90), null, null));
        saved().andExpect(jsonPath("$.alternatives[0].split").doesNotHaveJsonPath());
        mockMvc.perform(delete(incoming).header("x-api-version", "1")).andExpect(status().isNoContent());
        addItem(new AddItineraryItemRequest(TODAY, f.longValue(), null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("G", BigDecimal.valueOf(5), false, null), null))
                .andExpect(status().isNoContent());
        Number g = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[5].entryId");
        putFact(ITINERARY + "/entries/" + g + "/start", new UpdateItineraryEntryStartRequest("14:05"));
        putFact(ITINERARY + "/entries/" + g + "/end", new UpdateItineraryEntryEndRequest(TODAY, "14:30"));
        saved().andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(d))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T14:15+02:00"));
        putFact(ITINERARY + "/entries/" + g + "/end", new UpdateItineraryEntryEndRequest(TODAY, "14:10"));
        checkItinerary();
        var previousCheck = readCheckRequest();

        var transfer = new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.TEN,
                new BigDecimal("0.75"), "Via the arcade");
        putFact(ITINERARY + "/alternatives/" + alternative + "/transfers/OUTGOING", transfer);
        saved().andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-29T14:20+02:00"))
                .andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(d))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T14:15+02:00"))
                .andExpect(jsonPath("$.days[0].entries[5].timing.end").value("2027-03-29T14:10+02:00"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
        submitCheck(previousCheck).andExpect(status().isConflict());

        mockMvc.perform(delete(ITINERARY + "/entries/{entryId}", d).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.alternatives[0].reunionEntryId").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-29T14:20+02:00"))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer.mode").value("WALKING"))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer.distanceKm").value(0.75))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer.minutes").value(10))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer.note").value("Via the arcade"));

        mockMvc.perform(delete(ITINERARY + "/alternatives/{id}/transfers/OUTGOING", alternative).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(c))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer").doesNotHaveJsonPath());

        var replacement = schedule(4, TODAY, "17:00");
        mockMvc.perform(delete(ITINERARY + "/entries/{entryId}", c).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(replacement))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T12:10+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-29T14:10+02:00"));

        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(50, 80));
        putFact(ITINERARY + "/entries/" + a + "/end", new UpdateItineraryEntryEndRequest(TODAY, "12:30"));
        saved().andExpect(jsonPath("$.alternatives[0].split.entryId").value(a))
                .andExpect(jsonPath("$.alternatives[0].split.position").value("DURING"))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T12:10+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-29T14:10+02:00"));
    }

    @Test
    void anOpenBoundaryTransferCannotBeStrandedByShorteningTheTrip() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        Number path = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.alternatives[0].alternativeId");
        var outgoing = ITINERARY + "/alternatives/" + path + "/transfers/OUTGOING";
        putFact(outgoing, new UpdateItineraryBoundaryTransferRequest(TransferMode.BUS, BigDecimal.valueOf(30), null, null));

        var narrower = get("/trips/1/range/impact").header("x-api-version", "1")
                .param("fromDate", TODAY.toString()).param("toDate", TODAY.toString());
        mockMvc.perform(narrower).andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[0].kind").value("ALTERNATIVE_BOUNDARY"))
                .andExpect(jsonPath("$.blockers[0].date").value(TOMORROW.toString()));

        putFact(outgoing, new UpdateItineraryBoundaryTransferRequest(TransferMode.BUS, BigDecimal.valueOf(15), null, null));
        mockMvc.perform(narrower).andExpect(status().isOk()).andExpect(jsonPath("$.blockers").isEmpty());
    }

    @Test
    void addsAMealImmediatelyBeforeTheLockedFirstEntryOfAnAlternative() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "10:20", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        Number f = JsonPath.read(initial, "$.days[0].entries[1].entryId");
        Number alternative = JsonPath.read(initial, "$.alternatives[0].alternativeId");
        lock(f.longValue());
        putFact(ITINERARY + "/alternatives/" + alternative + "/transfers/INCOMING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, null, "Via the arcade"));

        addItem(new AddItineraryItemRequest(TODAY, null, null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, "Window table"),
                null, null, f.longValue())).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[1].name").value("Breakfast"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T09:50+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T10:20+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].alternativeId").value(alternative.longValue()))
                .andExpect(jsonPath("$.days[0].entries[2].entryId").value(f.longValue()))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T10:20+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].fixedStart").value(true))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T09:40+02:00"));
    }

    @Test
    void movingAMealBeforeALockedFirstEntryWorksBackwardsAndKeepsBothPathsBoundaryTravel() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 240, visit_duration_max_minutes = 240 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id IN (2, 3);
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        var approval = zoneReviewHeader("create-alternative");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "10:20", null, null), approval)
                .andExpect(status().isNoContent());
        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "11:30", null, null), approval)
                .andExpect(status().isNoContent());
        var savedPaths = saved().andReturn().getResponse().getContentAsString();
        Number f = JsonPath.read(savedPaths, "$.days[0].entries[1].entryId");
        Number park = JsonPath.read(savedPaths, "$.days[0].entries[2].entryId");
        Number destination = JsonPath.read(savedPaths, "$.days[0].entries[1].alternativeId");
        Number source = JsonPath.read(savedPaths, "$.days[0].entries[2].alternativeId");
        lock(f.longValue());
        putFact(ITINERARY + "/alternatives/" + destination + "/transfers/INCOMING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, null, "Approach the garden"));
        putFact(ITINERARY + "/alternatives/" + source + "/transfers/OUTGOING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, null, "Exit the park"));
        addItem(new AddItineraryItemRequest(TODAY, park.longValue(), null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, "Window table"), null))
                .andExpect(status().isNoContent());
        Number meal = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[3].entryId");

        move(meal.longValue(), new MoveItineraryEntryRequest(TODAY, f.longValue(), null, null, destination.longValue()))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].entryId").value(meal.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T09:50+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T10:20+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].note").value("Window table"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T10:20+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].fixedStart").value(true))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T09:40+02:00"))
                .andExpect(jsonPath("$.alternatives[0].incomingTransfer.note").value("Approach the garden"))
                .andExpect(jsonPath("$.alternatives[1].outgoingTransfer.note").value("Exit the park"))
                .andExpect(jsonPath("$.alternatives[1].periodEnd").value("2027-03-29T11:55+02:00"));
    }

    @Test
    void alternativePeriodsReserveInternalGapsAndBoundaryTravelButCanTouch() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 240, visit_duration_max_minutes = 240 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 110, visit_duration_max_minutes = 110 WHERE attraction_id = 2;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 3, visit_duration_max_minutes = 3 WHERE attraction_id = 3;
                """).executeUpdate();
        schedule(1, TODAY, "11:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "12:10", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        Number f = JsonPath.read(initial, "$.days[0].entries[1].entryId");
        Number path = JsonPath.read(initial, "$.alternatives[0].alternativeId");
        addItem(new AddItineraryItemRequest(TODAY, f.longValue(), null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("G", BigDecimal.valueOf(5), false, null), null))
                .andExpect(status().isNoContent());
        Number g = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[2].entryId");
        putFact(ITINERARY + "/entries/" + g + "/start", new UpdateItineraryEntryStartRequest("14:05"));
        putFact(ITINERARY + "/alternatives/" + path + "/transfers/INCOMING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, null, null));
        putFact(ITINERARY + "/alternatives/" + path + "/transfers/OUTGOING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(5), null, null));

        var message = "That change overlaps another alternative period. Choose another time or path.";
        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "14:01", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "14:11", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorMessage").value(message));
        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "14:15", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T12:00+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-29T14:15+02:00"))
                .andExpect(jsonPath("$.alternatives[1].periodStart").value("2027-03-29T14:15+02:00"))
                .andReturn().getResponse().getContentAsString();
        mockMvc.perform(put(ITINERARY + "/entries/{id}/planned-length", g).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.TEN))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorMessage").value(message));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void anAlternativeContinuesOnTheNextDateAndReservesItsMidnightGap() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 180, visit_duration_max_minutes = 180 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3, 4);
                UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 5, visit_duration_max_minutes = 5 WHERE attraction_id IN (3, 4);
                """).executeUpdate();
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        Number path = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.alternatives[0].alternativeId");

        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "00:30", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        var before = saved()
                .andExpect(jsonPath("$.days[0].entries[1].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-30T00:10+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T00:30+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T23:30+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-30T00:35+02:00"))
                .andReturn().getResponse().getContentAsString();

        postSchedule(new ScheduleAttractionRequest(4L, TOMORROW, "00:20", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("That change overlaps another alternative period. Choose another time or path."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void insertingBetweenCrossDateTransferEndpointsRequiresConfirmingTheLoss() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3, 4);
                UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 5, visit_duration_max_minutes = 5 WHERE attraction_id IN (3, 4);
                """).executeUpdate();
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(initial, "$.alternatives[0].alternativeId");
        Number f = JsonPath.read(initial, "$.days[0].entries[1].entryId");
        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "00:30", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        Number g = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[1].entries[0].entryId");

        var walk = new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.TEN, null);
        var bus = new ItineraryTransferStepDTO(TransferMode.BUS, BigDecimal.TEN, null);
        var steps = List.of(walk, bus);
        putTransfer(f.longValue(), g.longValue(), new UpdateItineraryTransferRequest(steps, null, null))
                .andExpect(status().isNoContent());
        var before = saved().andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer.toEntryId").value(g.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer.steps[*].minutes", contains(10, 10)))
                .andReturn().getResponse().getContentAsString();

        postSchedule(new ScheduleAttractionRequest(4L, TOMORROW, "00:20", null, null, null, null, path.longValue()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.fromEntryId").value(f.longValue()))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.toEntryId").value(g.longValue()))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.steps[*].mode", contains("WALKING", "BUS")));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var reordered = new ItineraryTransferDTO(f.longValue(), g.longValue(), List.of(bus, walk), null, null);
        postSchedule(new ScheduleAttractionRequest(4L, TOMORROW, "00:20", null, null, null, List.of(reordered), path.longValue()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var transfer = new ItineraryTransferDTO(f.longValue(), g.longValue(), steps, null, null);
        postSchedule(new ScheduleAttractionRequest(4L, TOMORROW, "00:20", null, null, null, List.of(transfer), path.longValue()))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[1].entries[0].attractionId").value(4))
                .andExpect(jsonPath("$.days[1].entries[1].entryId").value(g.longValue()))
                .andExpect(jsonPath("$.days[1].entries[1].timing.start").value("2027-03-30T00:30+02:00"));
    }

    @Test
    void anEmptyAlternativeDateOnlyPushesAnUnlockedMovePastOvernightOccupancy() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3);
                UPDATE trip_attraction SET visit_duration_min_minutes = 690, visit_duration_max_minutes = 690 WHERE attraction_id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60, note = 'Keep the note' WHERE attraction_id = 3;
                """).executeUpdate();
        var h = schedule(3, TODAY, "10:00");
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        lock(h);
        var before = saved().andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(before, "$.alternatives[0].alternativeId");
        var position = new MoveItineraryEntryRequest(TOMORROW, null, null, null, path.longValue());

        move(h, position).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The move conflicts with the fixed start of Park. Choose another position or day."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        putFact(ITINERARY + "/entries/" + h + "/fixed-start", new UpdateItineraryEntryFixedStartRequest(false));
        move(h, position).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T23:30+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(h))
                .andExpect(jsonPath("$.days[1].entries[0].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T11:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T12:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].tripNote").value("Keep the note"))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(false));
    }

    @Test
    void movingBeforeTheFirstEntryOfADateStartsAfterTheOvernightPredecessor() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3, 4);
                UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id IN (3, 4);
                """).executeUpdate();
        var moved = schedule(4L, TODAY, "10:00");
        schedule(1L, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        Number path = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.alternatives[0].alternativeId");
        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "00:30", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        Number following = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[1].entries[0].entryId");

        move(moved, new MoveItineraryEntryRequest(TOMORROW, following.longValue(), null, null, path.longValue()))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-30T00:10+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(moved))
                .andExpect(jsonPath("$.days[1].entries[0].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T00:10+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T00:40+02:00"))
                .andExpect(jsonPath("$.days[1].entries[1].entryId").value(following.longValue()))
                .andExpect(jsonPath("$.days[1].entries[1].timing.start").value("2027-03-30T00:40+02:00"));
    }

    @Test
    void extractingBeforeTheFirstEntryOfADateStartsAfterTheShortenedOvernightHost() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3, 4);
                UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id IN (3, 4);
                """).executeUpdate();
        schedule(1L, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        Number host = JsonPath.read(before, "$.days[0].entries[1].entryId");
        Number path = JsonPath.read(before, "$.alternatives[0].alternativeId");
        join(host.longValue(), new JoinItineraryAttractionRequest(4L, null, null, null)).andExpect(status().isNoContent());
        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "00:50", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        Number following = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[1].entries[0].entryId");

        extract(host.longValue(), 4L,
                new ExtractGroupedAttractionRequest(TOMORROW, following.longValue(), null, null, path.longValue()))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-30T00:10+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.days[1].entries[0].attractionId").value(4))
                .andExpect(jsonPath("$.days[1].entries[0].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T00:10+02:00"))
                .andExpect(jsonPath("$.days[1].entries[1].timing.start").value("2027-03-30T00:50+02:00"));
    }

    @Test
    void anOvernightArrivalLeavesJustOneStartWhenBothOccurrencesOfTheSavedClockConflict() throws Exception {
        var beforeRepeat = LocalDate.of(2027, 10, 30);
        var repeat = beforeRepeat.plusDays(1);
        seedTrip(beforeRepeat, repeat);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3);
                UPDATE trip_attraction SET visit_duration_min_minutes = 270, visit_duration_max_minutes = 270 WHERE attraction_id = 2;
                """).executeUpdate();
        var h = schedule(3, beforeRepeat, "02:30");
        schedule(1, beforeRepeat, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, beforeRepeat, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        Number path = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.alternatives[0].alternativeId");

        move(h, new MoveItineraryEntryRequest(repeat, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-10-31T03:00+01:00"))
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(h))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-10-31T03:00+01:00"));
    }

    @Test
    void anAlternativeCannotExpandThroughAnEqualOffsetZoneChangingJourney() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3);
                UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var sharedJourney = addJourney(TOMORROW, "00:30", "Europe/Belgrade", "Europe/Paris", 60);
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(40, 90));
        var before = saved().andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(sharedJourney))
                .andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(before, "$.alternatives[0].alternativeId");
        Number f = JsonPath.read(before, "$.days[0].entries[1].entryId");
        var message = "An alternative cannot change the itinerary time zone. Review the journey or transfer on the main path first.";

        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "02:30", null, null, null, null, path.longValue()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        mockMvc.perform(put(ITINERARY + "/entries/{id}/end", f).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryEndRequest(TOMORROW, "00:45"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @CsvSource({"INCOMING,00:10", "OUTGOING,23:45"})
    void openAlternativeTravelMustFitWithinTheTrip(String direction, String clock) throws Exception {
        seedTrip(TODAY, TODAY);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 1440, visit_duration_max_minutes = 1440 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 10, visit_duration_max_minutes = 10 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "00:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, clock, null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(before, "$.alternatives[0].alternativeId");
        var travel = new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(20), null, null);
        mockMvc.perform(put(ITINERARY + "/alternatives/{id}/transfers/{direction}", path, direction)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(travel)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Keep the alternative's boundary travel within the trip dates."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @ValueSource(strings = {"09:10", "10:40", "11:00"})
    void anAlternativeCannotSkipTheZoneChangingTransferBeforeItsReunion(String proposedStart) throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id IN (1, 2);
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 3;
                """).executeUpdate();
        var from = schedule(1, TODAY, "09:00");
        var reunion = schedule(2, TODAY, "11:00");
        var journey = new UpdateItineraryTransferRequest(TransferMode.TRAIN, BigDecimal.valueOf(30), null, "Europe/Paris");
        var approval = zoneApproval(requiresZoneReview(putTransfer(from, reunion, journey)));
        mockMvc.perform(put(ITINERARY + "/transfers/{fromEntryId}/{toEntryId}", from, reunion)
                        .header("x-api-version", "1").headers(zoneReviewHeader(approval))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(journey)))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        var proposed = new ScheduleAttractionRequest(3L, TODAY, proposedStart, null, null);
        var message = "An alternative cannot change the itinerary time zone. Review the journey or transfer on the main path first.";
        postSchedule(proposed)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        postSchedule(proposed, zoneReviewHeader("create-alternative"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aDateWithNoStartsStillBelongsToAnOvernightAlternative() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 100, visit_duration_max_minutes = 100 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andReturn().getResponse().getContentAsString();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", TODAY.toString()).param("toDate", TODAY.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[0].kind").value("OVERNIGHT_ENTRY"))
                .andExpect(jsonPath("$.blockers[0].date").value(TOMORROW.toString()))
                .andExpect(jsonPath("$.blockers[0].content").value("Garden"));
        mockMvc.perform(put("/trips/1/range").header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateTripRangeRequest(TODAY, TODAY))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary entry \"Garden\" uses 2027-03-30. Keep that date or move or edit the entry first."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void movingTheContentsOfAnExtendedTripDayKeepsItsGroupsPathsAndTransfers() throws Exception {
        var start = LocalDate.parse("2027-06-10");
        var source = LocalDate.parse("2027-06-16");
        var target = LocalDate.parse("2027-06-18");
        seedTrip(start, source);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id IN (1, 2);
                UPDATE trip_attraction SET visit_duration_min_minutes = 15, visit_duration_max_minutes = 15, note = 'Use the west gate' WHERE attraction_id = 3;
                UPDATE trip_attraction SET visit_duration_min_minutes = 20, visit_duration_max_minutes = 20, attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id = 4;
                """).executeUpdate();
        var market = schedule(1, source, "09:00");
        var garden = schedule(2, source, "11:00");
        lock(market);
        join(market, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                TransferMode.WALKING, BigDecimal.TEN, "Through the square", null, new BigDecimal("0.75")))
                .andExpect(status().isNoContent());
        postSchedule(new ScheduleAttractionRequest(4L, source, "09:20", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        Number alternative = JsonPath.read(before, "$.alternatives[0].alternativeId");
        Number gallery = JsonPath.read(before, "$.days[6].entries[2].entryId");
        putFact(ITINERARY + "/alternatives/" + alternative + "/transfers/INCOMING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(5), null, "Via the arcade"));
        putFact(ITINERARY + "/days/" + source + "/note", new UpdateItineraryDayNoteRequest("Bring the tickets."));
        putFact("/trips/1/range", new UpdateTripRangeRequest(start, target));

        moveDay(source, new MoveItineraryDayRequest(target)).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[6].entries").isEmpty())
                .andExpect(jsonPath("$.days[6].note").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[8].note").value("Bring the tickets."))
                .andExpect(jsonPath("$.days[8].entries[*].entryId", contains(market.intValue(), garden.intValue(), gallery.intValue())))
                .andExpect(jsonPath("$.days[8].entries[*].fixedStart", contains(true, false, false)))
                .andExpect(jsonPath("$.days[8].entries[*].timing.start",
                        contains("2027-06-18T09:00+02:00", "2027-06-18T11:00+02:00", "2027-06-18T09:20+02:00")))
                .andExpect(jsonPath("$.days[8].entries[0].timing.end").value("2027-06-18T10:15+02:00"))
                .andExpect(jsonPath("$.days[8].entries[0].groupedAttractions[0].attractionId").value(3))
                .andExpect(jsonPath("$.days[8].entries[0].groupedAttractions[0].tripNote").value("Use the west gate"))
                .andExpect(jsonPath("$.days[8].entries[0].outgoingTransfer.toEntryId").value(garden))
                .andExpect(jsonPath("$.days[8].entries[0].outgoingTransfer.steps[0].distanceKm").value(0.75))
                .andExpect(jsonPath("$.days[8].entries[0].outgoingTransfer.note").value("Through the square"))
                .andExpect(jsonPath("$.days[8].entries[2].alternativeId").value(alternative))
                .andExpect(jsonPath("$.alternatives[0].incomingTransfer.note").value("Via the arcade"));
    }

    @Test
    void aDayMoveCannotSplitAMultiDateAlternative() throws Exception {
        var nextEmpty = TOMORROW.plusDays(1);
        seedTrip(TODAY, nextEmpty);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET visit_duration_min_minutes = 20, visit_duration_max_minutes = 20, attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3);
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "09:15", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        Number path = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.alternatives[0].alternativeId");
        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "09:00", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        moveDay(TODAY, new MoveItineraryDayRequest(nextEmpty))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The alternative containing \"Garden\" spans multiple days and must move together. Use the trip date dialog to shift the whole itinerary."))
                .andExpect(jsonPath("$.dayMovePreview.blocked").value(true));
        moveDay(TODAY, new MoveItineraryDayRequest(TOMORROW))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.dayMovePreview.blocked").value(true));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void removingDayContentsUnschedulesAttractionsAndDeletesItineraryItems() throws Exception {
        seedTrip(TODAY, TOMORROW, 6);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30;
                UPDATE trip_attraction SET note = 'Use the west gate' WHERE attraction_id = 3;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false WHERE attraction_id = 4;
                UPDATE attraction SET category = 'DRINK' WHERE id = 6;
                """).executeUpdate();
        var market = schedule(1, TODAY, "09:00");
        join(market, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(market, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        postSchedule(new ScheduleAttractionRequest(4L, TODAY, "09:20", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var lookout = schedule(5, TOMORROW, "10:00");
        lock(lookout);
        putFact(ITINERARY + "/days/" + TOMORROW + "/note", new UpdateItineraryDayNoteRequest("Keep this note."));
        putFact(ITINERARY + "/days/" + TODAY + "/note", new UpdateItineraryDayNoteRequest("Bring the tickets."));
        addItem(new AddItineraryItemRequest(TODAY, market, null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Lunch", BigDecimal.valueOf(30), false, "Window table"), null))
                .andExpect(status().isNoContent());
        Number lunch = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[1].entryId");
        join(lunch.longValue(), new JoinItineraryAttractionRequest(6L, null, null, null)).andExpect(status().isNoContent());
        putFact(ITINERARY + "/entries/" + lunch + "/start", new UpdateItineraryEntryStartRequest("11:00"));
        addItem(new AddItineraryItemRequest(TODAY, lunch.longValue(), null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect tickets", BigDecimal.TEN, false, "Main entrance"), null))
                .andExpect(status().isNoContent());
        Number tickets = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[2].entryId");
        addItem(new AddItineraryItemRequest(TODAY, tickets.longValue(), null, null, ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(new TransportRouteDTO(TransportMode.TRAIN, "Central", "Harbour"),
                        BigDecimal.valueOf(20), false, "Carriage 2")))
                .andExpect(status().isNoContent());
        var planned = saved().andReturn().getResponse().getContentAsString();
        Number alternative = JsonPath.read(planned, "$.alternatives[0].alternativeId");
        putTransfer(market, lunch.longValue(), walking(10)).andExpect(status().isNoContent());
        putFact(ITINERARY + "/alternatives/" + alternative + "/transfers/INCOMING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(5), null, "Via the arcade"));
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();
        Number train = JsonPath.read(before, "$.days[0].entries[3].entryId");
        Number gallery = JsonPath.read(before, "$.days[0].entries[4].entryId");
        String boundaryApproval = JsonPath.read(before, "$.alternatives[0].boundaryRemovalApproval");
        var removed = Set.of(new EntryToRemove(market, "Market", null, Set.of(2L, 3L)),
                new EntryToRemove(lunch.longValue(), "Lunch", "Window table", Set.of(6L)),
                new EntryToRemove(tickets.longValue(), "Collect tickets", "Main entrance", Set.of()),
                new EntryToRemove(train.longValue(), "Central \u2192 Harbour", "Carriage 2", Set.of()),
                new EntryToRemove(gallery.longValue(), "Gallery", null, Set.of()));
        var transfer = new ItineraryTransferDTO(market, lunch.longValue(), TransferMode.WALKING, 10, null);
        var ending = Set.of(new EndingAlternative(alternative.longValue(), boundaryApproval));

        var withoutTransfer = new RemoveItineraryDayContentsRequest("Bring the tickets.", removed, Set.of(), List.of(), ending);
        removeDayContents(TODAY, withoutTransfer).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("The day's plans have changed. Reload the itinerary to review the current plans."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var approved = new RemoveItineraryDayContentsRequest("Bring the tickets.", removed, Set.of(), List.of(transfer), ending);
        removeDayContents(TODAY, approved).andExpect(status().isNoContent())
                .andExpect(header().string("Location", "http://localhost" + ITINERARY));
        saved().andExpect(jsonPath("$.days[*].date", contains(TODAY.toString(), TOMORROW.toString())))
                .andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[0].note").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[1].note").value("Keep this note."))
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(lookout))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value(TOMORROW + "T10:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value(TOMORROW + "T10:30+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", containsInAnyOrder(1, 2, 3, 4, 6)))
                .andExpect(jsonPath("$.unscheduledAttractions[?(@.attractionId == 3)].tripNote", contains("Use the west gate")))
                .andExpect(jsonPath("$.alternatives").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void removingMovedPlansEndsTheirMovedDayNotice() throws Exception {
        seedTrip(TODAY, TOMORROW);
        addItem(new AddItineraryItemRequest(TODAY, null, "18:00", "Europe/Rome", ItineraryItemKind.MEAL,
                new ItineraryItemFields("Dinner", BigDecimal.valueOf(30), false, null), null))
                .andExpect(status().isNoContent());
        checkItinerary();
        entityManager.clear();
        moveDay(TODAY, new MoveItineraryDayRequest(TOMORROW)).andExpect(status().isNoContent());
        var moved = saved().andExpect(jsonPath("$.days[1].move.fromDate").value(TODAY.toString()))
                .andReturn().getResponse().getContentAsString();
        Number dinner = JsonPath.read(moved, "$.days[1].entries[0].entryId");
        var approval = new RemoveItineraryDayContentsRequest(null, Set.of(new EntryToRemove(dinner.longValue(), "Dinner",
                null, Set.of())), Set.of(), List.of(), Set.of());

        removeDayContents(TOMORROW, approval).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].move").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void removingDayContentsAcceptsTheFullSavedAttractionName() throws Exception {
        seedTrip();
        var name = "A".repeat(2048);
        entityManager.createNativeQuery("UPDATE attraction SET name = :name WHERE id = 1")
                .setParameter("name", name).executeUpdate();
        var entry = schedule(1, TODAY, "09:00");
        checkItinerary();
        var approved = new RemoveItineraryDayContentsRequest(null,
                Set.of(new EntryToRemove(entry, name, null, Set.of())), Set.of(), List.of(), Set.of());

        removeDayContents(TODAY, approved).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[?(@.attractionId == 1)].name", contains(name)))
                .andExpect(jsonPath("$.changeNotices[0].subject").value(name))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED")));
    }

    @Test
    void removingDayContentsKeepsTheStayAndOnlyRemovesItsDisconnectedTransfer() throws Exception {
        seedTrip();
        var booking = new ItineraryStayFields("Guesthouse", TODAY, 1, "15:00", "10:00", "Booking 321");
        addStay(new CreateItineraryStayRequest(booking, null, "18:00", "09:00", "Europe/Rome"))
                .andExpect(status().isNoContent());
        Number checkIn = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[0].entryId");
        addItem(new AddItineraryItemRequest(TODAY, checkIn.longValue(), null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Dinner", BigDecimal.valueOf(30), false, null), null))
                .andExpect(status().isNoContent());
        Number dinner = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[1].entryId");
        putFact(ITINERARY + "/entries/" + dinner + "/start", new UpdateItineraryEntryStartRequest("19:00"));
        putTransfer(checkIn.longValue(), dinner.longValue(), walking(10)).andExpect(status().isNoContent());

        var approved = new RemoveItineraryDayContentsRequest(null,
                Set.of(new EntryToRemove(dinner.longValue(), "Dinner", null, Set.of())), Set.of(checkIn.longValue()),
                List.of(new ItineraryTransferDTO(checkIn.longValue(), dinner.longValue(), TransferMode.WALKING, 10, null)),
                Set.of());
        removeDayContents(TODAY, approved).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].entryId", contains(checkIn.intValue())))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value(TODAY + "T18:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value(TOMORROW + "T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].stay.arrivalDate").value(TODAY.toString()))
                .andExpect(jsonPath("$.days[0].entries[0].stay.nights").value(1))
                .andExpect(jsonPath("$.days[0].entries[0].stay.note").value("Booking 321"));
        removeDayContents(TODAY, approved).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("There are no plans to remove from this day."));
    }

    @Test
    void removingOneDayOfAnAlternativeKeepsTheOtherDayAndItsBoundaryTravel() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET visit_duration_min_minutes = 20, visit_duration_max_minutes = 20, attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3);
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "09:15", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(initial, "$.alternatives[0].alternativeId");
        Number garden = JsonPath.read(initial, "$.days[0].entries[1].entryId");
        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "09:00", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        Number park = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[1].entries[0].entryId");
        putTransfer(garden.longValue(), park.longValue(), walking(10)).andExpect(status().isNoContent());
        putFact(ITINERARY + "/alternatives/" + path + "/transfers/OUTGOING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.BUS, BigDecimal.TEN, null, "Via the arcade"));

        var approved = new RemoveItineraryDayContentsRequest(null,
                Set.of(new EntryToRemove(park.longValue(), "Park", null, Set.of())), Set.of(),
                List.of(new ItineraryTransferDTO(garden.longValue(), park.longValue(), TransferMode.WALKING, 10, null)),
                Set.of());
        removeDayContents(TOMORROW, approved).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(garden.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value(TODAY + "T09:15+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value(TODAY + "T09:35+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.alternatives[0].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer.note").value("Via the arcade"));
    }

    @Test
    void removingANoteOnlyDaysContentsRequiresCurrentReviewWithoutInvalidatingTheCheck() throws Exception {
        seedTrip();
        var notePath = ITINERARY + "/days/" + TODAY + "/note";
        putFact(notePath, new UpdateItineraryDayNoteRequest("Original day note"));
        checkItinerary();
        mockMvc.perform(put("/trips/1/range").header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateTripRangeRequest(TOMORROW, TOMORROW))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Those dates would remove the day note on " + TODAY + ". Keep that date or clear its day note first."));
        var original = new RemoveItineraryDayContentsRequest("Original day note", Set.of(), Set.of(), List.of(), Set.of());
        putFact(notePath, new UpdateItineraryDayNoteRequest("Updated day note"));

        removeDayContents(TODAY, original).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("The day's plans have changed. Reload the itinerary to review the current plans."));
        saved().andExpect(jsonPath("$.days[0].note").value("Updated day note"))
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"));

        var current = new RemoveItineraryDayContentsRequest("Updated day note", Set.of(), Set.of(), List.of(), Set.of());
        removeDayContents(TODAY, current).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].note").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void removingADaysJourneyReviewsZoneInheritanceWithoutChangingTheNextDaysClocks() throws Exception {
        seedTrip();
        long journey = addJourney(TODAY, "11:00", "Europe/Rome", "Europe/Athens", 60);
        long market = schedule(1, TOMORROW, "09:00");
        var before = saved().andReturn().getResponse().getContentAsString();
        var approved = new RemoveItineraryDayContentsRequest(null,
                Set.of(new EntryToRemove(journey, "A \u2192 B", null, Set.of())), Set.of(), List.of(), Set.of());
        var preview = requiresZoneReview(removeDayContents(TODAY, approved))
                .andExpect(jsonPath("$.zonePreview.entries[0].entryId").value(market))
                .andExpect(jsonPath("$.zonePreview.entries[0].before.start").value(TOMORROW + "T09:00+03:00"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value(TOMORROW + "T09:00+02:00"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.zone").value("Europe/Rome"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        removeDayContents(TODAY, approved, zoneReviewHeader(zoneApproval(preview))).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value(TOMORROW + "T09:00+02:00"));
    }

    @Test
    void removingADaysJourneyIsBlockedWhenTheInheritedZoneWouldChangeAnEndClock() throws Exception {
        var beforeDst = LocalDate.of(2027, 3, 27);
        var dst = beforeDst.plusDays(1);
        seedTrip(beforeDst, dst);
        entityManager.createNativeQuery("UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40 WHERE attraction_id = 1").executeUpdate();
        long journey = addJourney(beforeDst, "11:00", "Europe/Rome", "Europe/London", 60);
        schedule(1, dst, "00:50");
        var before = saved().andExpect(jsonPath("$.days[1].entries[0].timing.end").value(dst + "T02:30+01:00"))
                .andReturn().getResponse().getContentAsString();

        var approved = new RemoveItineraryDayContentsRequest(null,
                Set.of(new EntryToRemove(journey, "A \u2192 B", null, Set.of())), Set.of(), List.of(), Set.of());
        removeDayContents(beforeDst, approved).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Removing these plans would change the clock for \"Market\". Edit that entry or its journey before removing the day's plans."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void removingADaysJourneyRequiresReviewOfARepeatedRetainedClock() throws Exception {
        var beforeDst = LocalDate.of(2027, 10, 30);
        var dst = beforeDst.plusDays(1);
        seedTrip(beforeDst, dst);
        entityManager.createNativeQuery("UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id = 1").executeUpdate();
        long journey = addJourney(beforeDst, "11:00", "Europe/Rome", "Africa/Tunis", 60);
        var market = schedule(1, dst, "02:30");
        var before = saved().andReturn().getResponse().getContentAsString();

        var approved = new RemoveItineraryDayContentsRequest(null,
                Set.of(new EntryToRemove(journey, "A \u2192 B", null, Set.of())), Set.of(), List.of(), Set.of());
        requiresZoneStartChoice(removeDayContents(beforeDst, approved))
                .andExpect(jsonPath("$.zoneStartChoices.entryId").value(market))
                .andExpect(jsonPath("$.zoneStartChoices.options[*].offset", contains("+02:00", "+01:00")));
        var occurrence = ";" + market + "=+01:00";
        var review = requiresZoneReview(removeDayContents(beforeDst, approved, zoneReviewHeader(occurrence)))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.zone").value("Europe/Rome"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value(dst + "T02:30+01:00"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.end").value(dst + "T03:00+01:00"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var zoneApproval = zoneApproval(review);
        requiresZoneStartChoice(removeDayContents(beforeDst, approved, zoneReviewHeader(zoneApproval)));
        removeDayContents(beforeDst, approved, zoneReviewHeader(zoneApproval + occurrence)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value(dst + "T02:30+01:00"));
    }

    @Test
    void movingAStayEndpointRequiresReviewAndKeepsTheBooking() throws Exception {
        var checkOut = TOMORROW.plusDays(1);
        var empty = checkOut.plusDays(1);
        seedTrip(TODAY, empty);
        var booking = new ItineraryStayFields("Guesthouse", TOMORROW, 1, "15:00", "10:00", "Booking 321");
        addStay(new CreateItineraryStayRequest(booking, null, "18:30", "09:00", "Europe/Rome"))
                .andExpect(status().isNoContent());
        checkItinerary();
        entityManager.clear();
        var before = saved().andReturn().getResponse().getContentAsString();
        Number endpoint = JsonPath.read(before, "$.days[1].entries[0].entryId");

        moveDay(TOMORROW, new MoveItineraryDayRequest(empty))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The move would leave the check-out for \"Guesthouse\" on or before its check-in. A stay must have at least one night."))
                .andExpect(jsonPath("$.dayMovePreview.confirmation").doesNotHaveJsonPath());

        var review = moveDay(TOMORROW, new MoveItineraryDayRequest(TODAY))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.dayMovePreview.stays[0].previousArrival").value(TOMORROW.toString()))
                .andExpect(jsonPath("$.dayMovePreview.stays[0].previousNights").value(1))
                .andExpect(jsonPath("$.dayMovePreview.stays[0].arrival").value(TODAY.toString()))
                .andExpect(jsonPath("$.dayMovePreview.stays[0].nights").value(2))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        moveDay(TOMORROW, new MoveItineraryDayRequest(TODAY, null, JsonPath.read(review, "$.dayMovePreview.confirmation"), false))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(endpoint))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value(TODAY + "T18:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].stay.arrivalDate").value(TODAY.toString()))
                .andExpect(jsonPath("$.days[0].entries[0].stay.nights").value(2))
                .andExpect(jsonPath("$.days[0].move.stayChanges[0].name").value("Guesthouse"))
                .andExpect(jsonPath("$.days[0].move.stayChanges[0].previousArrival").value(TOMORROW.toString()))
                .andExpect(jsonPath("$.days[0].move.stayChanges[0].arrival").value(TODAY.toString()))
                .andExpect(jsonPath("$.days[0].move.stayChanges[0].previousNights").value(1))
                .andExpect(jsonPath("$.days[0].move.stayChanges[0].nights").value(2))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value(checkOut + "T09:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].stay.checkInFrom").value("15:00"))
                .andExpect(jsonPath("$.days[2].entries[0].stay.checkOutBy").value("10:00"))
                .andExpect(jsonPath("$.days[2].entries[0].stay.note").value("Booking 321"));
    }

    @Test
    void movingAJourneyRemapsTheZonesInTheNewOrderOfDays() throws Exception {
        var target = TOMORROW.plusDays(1);
        seedTrip(TODAY, target);
        long journey = addJourney(TODAY, "11:00", "Europe/Rome", "Europe/Athens", 60);
        long market = schedule(1, TOMORROW, "09:00");
        var before = saved().andExpect(jsonPath("$.days[1].entries[0].timing.start").value(TOMORROW + "T09:00+03:00"))
                .andReturn().getResponse().getContentAsString();

        var review = moveDay(TODAY, new MoveItineraryDayRequest(target))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.dayMovePreview.timings[0].entryId").value(market))
                .andExpect(jsonPath("$.dayMovePreview.timings[0].after.zone").value("Europe/Rome"))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        moveDay(TODAY, new MoveItineraryDayRequest(target, null, JsonPath.read(review, "$.dayMovePreview.confirmation"), false))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value(TOMORROW + "T09:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].entryId").value(journey))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value(target + "T11:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.end").value(target + "T13:00+03:00"));
    }

    @Test
    void shiftingAnAlternativeAcrossDstKeepsItsCrossDateTransferAndDerivesANewReunion() throws Exception {
        var first = LocalDate.of(2027, 3, 25);
        var second = first.plusDays(1);
        seedTrip(first, second);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false
                WHERE attraction_id IN (2, 3);
                UPDATE trip_attraction SET visit_duration_min_minutes = 180, visit_duration_max_minutes = 180 WHERE attraction_id = 2;
                UPDATE trip_attraction SET visit_duration_min_minutes = 5, visit_duration_max_minutes = 5 WHERE attraction_id IN (3, 4, 5);
                """).executeUpdate();
        schedule(1, first, "22:00");
        var earlyReunion = schedule(4, second, "04:20");
        var lateReunion = schedule(5, second, "05:00");
        postSchedule(new ScheduleAttractionRequest(2L, first, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(initial, "$.alternatives[0].alternativeId");
        Number f = JsonPath.read(initial, "$.days[0].entries[1].entryId");
        postSchedule(new ScheduleAttractionRequest(3L, second, "04:00", null, null, null, null, path.longValue()))
                .andExpect(status().isNoContent());
        Number g = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[1].entries[2].entryId");
        putTransfer(f.longValue(), g.longValue(), walking(60)).andExpect(status().isNoContent());
        putFact(ITINERARY + "/alternatives/" + path + "/transfers/OUTGOING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.BUS, BigDecimal.TEN, null, "Last bus"));
        saved().andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(earlyReunion))
                .andExpect(jsonPath("$.days[*].statistics.sightseeingMinutes", contains(270, 15)));

        var from = first.plusDays(2);
        var to = second.plusDays(2);
        var impact = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", from.toString()).param("toDate", to.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers").isEmpty())
                .andExpect(jsonPath("$.movedDays[1].entries[2].start").value("2027-03-28T04:30+02:00"))
                .andReturn().getResponse().getContentAsString();
        putFact("/trips/1/range", new UpdateTripRangeRequest(from, to, null, null, null,
                JsonPath.read(impact, "$.confirmation")));
        saved().andExpect(jsonPath("$.days[*].date", contains(from.toString(), to.toString())))
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(f.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer.toEntryId").value(g.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer.steps[0].minutes").value(60))
                .andExpect(jsonPath("$.days[1].entries[2].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[1].entries[2].timing.start").value("2027-03-28T04:30+02:00"))
                .andExpect(jsonPath("$.alternatives[0].periodEnd").value("2027-03-28T04:45+02:00"))
                .andExpect(jsonPath("$.alternatives[0].outgoingTransfer.note").value("Last bus"))
                .andExpect(jsonPath("$.alternatives[0].reunionEntryId").value(lateReunion))
                .andExpect(jsonPath("$.days[*].statistics.sightseeingMinutes", contains(270, 15)))
                .andExpect(jsonPath("$.days[*].statistics.walkingMinutes", contains(0, 0)))
                .andExpect(jsonPath("$.days[*].statistics.rideMinutes", contains(0, 0)))
                .andExpect(jsonPath("$.days[*].statistics.freeMinutes", contains(0, 35)));
    }

    @Test
    void anItemAddedAfterAnEarlierDateRequestsAClockWhenThePositionSuppliesNone() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 20, visit_duration_max_minutes = 20 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "22:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "23:30", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        Number path = JsonPath.read(before, "$.alternatives[0].alternativeId");
        Number f = JsonPath.read(before, "$.days[0].entries[1].entryId");
        var item = new ItineraryItemFields("Pick up tickets", BigDecimal.TEN, false, "Use the side entrance");

        addItem(new AddItineraryItemRequest(TOMORROW, f.longValue(), null, null, ItineraryItemKind.OTHER, item, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Enter the required timing details to add this item."))
                .andExpect(jsonPath("$.schedulingInputs.requiredInputs", contains("START")));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        addItem(new AddItineraryItemRequest(TOMORROW, f.longValue(), "00:30", null, ItineraryItemKind.OTHER, item, null))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T23:50+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].alternativeId").value(path.longValue()))
                .andExpect(jsonPath("$.days[1].entries[0].name").value("Pick up tickets"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T00:30+02:00"));
    }

    @Test
    void briefStopsCannotOpenTwoAlternativesAtTheSameInstant() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 0, visit_duration_max_minutes = 0 WHERE attraction_id IN (2, 3);
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "10:00", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "10:00", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorMessage")
                        .value("That change overlaps another alternative period. Choose another time or path."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void changingASavedStartConfirmsTheAlternativeAndDisconnectedTransferTogether() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = 2;
                """).executeUpdate();
        var market = schedule(1, TODAY, "10:00");
        var garden = schedule(2, TODAY, "11:30");
        putTransfer(market, garden, new UpdateItineraryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, "Bridge"))
                .andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();
        var start = mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("10:30"));
        var path = ITINERARY + "/entries/{id}/start";

        mockMvc.perform(put(path, garden).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(start))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Confirm the new alternative path before saving."))
                .andExpect(jsonPath("$.alternativePreview.transfersToRemove[0].transfer.note").value("Bridge"))
                .andExpect(jsonPath("$.alternativePreview.approval").doesNotHaveJsonPath());
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(put(path, garden).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(start)
                        .headers(zoneReviewHeader("create-alternative")))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T11:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(garden))
                .andExpect(jsonPath("$.days[0].entries[1].alternativeOriginator").value(true))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T10:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false));
    }

    @Test
    void anEarlierOverlapStillRequiresAnAlternativeInTheZoneBeforeTheFlight() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id = 2
                """).executeUpdate();
        addJourney(TODAY, "15:50", "Europe/Vienna", "Europe/Dublin", 170);
        schedule(1, TODAY, "08:00");
        var garden = schedule(2, TODAY, "19:00");
        var before = saved().andReturn().getResponse().getContentAsString();
        var path = ITINERARY + "/entries/" + garden + "/start";
        var edit = mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("08:15"));

        mockMvc.perform(put(path).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON).content(edit))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.alternativePreview.timing.start").value("2027-03-29T08:15+02:00"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(put(path).header("x-api-version", "1").headers(zoneReviewHeader("create-alternative"))
                        .contentType(MediaType.APPLICATION_JSON).content(edit))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[2].entryId").value(garden))
                .andExpect(jsonPath("$.days[0].entries[2].alternativeOriginator").value(true))
                .andExpect(jsonPath("$.days[0].entries[2].timing.zone").value("Europe/Vienna"))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T08:15+02:00"));
    }

    @Test
    void anEarlierMealStaysOnItsAlternativeWithItsGroupAndLeavesTheMainPathAlone() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false WHERE attraction_id IN (2, 3);
                UPDATE attraction SET category = 'FOOD' WHERE id = 3;
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "09:45", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var original = saved().andReturn().getResponse().getContentAsString();
        Number garden = JsonPath.read(original, "$.days[0].entries[1].entryId");
        Number alternative = JsonPath.read(original, "$.days[0].entries[1].alternativeId");
        addItem(new AddItineraryItemRequest(TODAY, garden.longValue(), null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, null), null))
                .andExpect(status().isNoContent());
        var meal = mapper.readValue(saved().andReturn().getResponse().getContentAsString(), GetItineraryResponse.class)
                .days().getFirst().entries().getLast().entryId();
        join(meal, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();

        putFact(ITINERARY + "/entries/" + meal + "/start", new UpdateItineraryEntryStartRequest("09:15"));

        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Breakfast", "Garden")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start", contains(
                        "2027-03-29T09:00+02:00", "2027-03-29T09:15+02:00", "2027-03-29T09:45+02:00")))
                .andExpect(jsonPath("$.days[0].entries[1].alternativeId").value(alternative.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].groupedAttractions[0].attractionId").value(3))
                .andExpect(jsonPath("$.days[0].entries[2].alternativeOriginator").value(true))
                .andExpect(jsonPath("$.changeNotices[*].subject", contains("Breakfast")))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("START_CHANGED", "ENTRY_MOVED")));
    }

    @Test
    void anAlternativeOutlivesItsOriginatorAndDisappearsOnlyWhenEmpty() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = 2;
                """).executeUpdate();
        var market = schedule(1, TODAY, "10:00");
        var draft = new ScheduleAttractionRequest(2L, TODAY, "10:30", null, null);
        postSchedule(draft, zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        addItem(new AddItineraryItemRequest(TODAY, market, null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Lunch", BigDecimal.valueOf(20), false, "Window table"), null))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        Number lunch = JsonPath.read(initial, "$.days[0].entries[1].entryId");
        Number originator = JsonPath.read(initial, "$.days[0].entries[2].entryId");
        Number alternative = JsonPath.read(initial, "$.days[0].entries[2].alternativeId");
        putFact(ITINERARY + "/alternatives/" + alternative + "/transfers/INCOMING",
                new UpdateItineraryBoundaryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, null, "Via the gate"));

        move(lunch.longValue(), new MoveItineraryEntryRequest(TODAY, originator.longValue(), null, null,
                alternative.longValue()))
                .andExpect(status().isNoContent());
        putFact(ITINERARY + "/entries/" + lunch + "/start", new UpdateItineraryEntryStartRequest("10:00"));
        mockMvc.perform(put(ITINERARY + "/entries/{id}/start", originator).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("10:10"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("That timing conflicts with Lunch. Choose another clock or length."))
                .andExpect(jsonPath("$.alternativePreview").doesNotExist());
        var transfer = new ItineraryTransferDTO(lunch.longValue(), originator.longValue(), TransferMode.WALKING, 5, "Arcade");
        putTransfer(lunch.longValue(), originator.longValue(),
                new UpdateItineraryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(5), "Arcade"))
                .andExpect(status().isNoContent());
        var removal = delete(ITINERARY + "/entries/{id}", originator).header("x-api-version", "1");
        mockMvc.perform(removal).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.note").value("Arcade"));
        saved().andExpect(jsonPath("$.days[0].entries[2].entryId").value(originator.longValue()));
        mockMvc.perform(removal.contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RemoveItineraryEntryRequest(List.of(transfer)))))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Lunch")))
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(lunch.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].alternativeId").value(alternative.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T10:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T10:20+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].note").value("Window table"))
                .andExpect(jsonPath("$.alternatives[0].periodStart").value("2027-03-29T09:50+02:00"))
                .andExpect(jsonPath("$.alternatives[0].incomingTransfer.note").value("Via the gate"));
        putFact(ITINERARY + "/entries/" + lunch + "/start", new UpdateItineraryEntryStartRequest("11:15"));
        saved().andExpect(jsonPath("$.days[0].entries[1].alternativeId").value(alternative.longValue()));
        putFact(ITINERARY + "/entries/" + lunch + "/fixed-start", new UpdateItineraryEntryFixedStartRequest(true));

        var beforeLoss = saved().andReturn().getResponse().getContentAsString();
        mockMvc.perform(delete(ITINERARY + "/entries/{id}", lunch).header("x-api-version", "1"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.boundaryRemoval.transfers[0].transfer.note").value("Via the gate"));
        var proposal = move(lunch.longValue(), TODAY, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.boundaryRemoval.transfers[0].direction").value("INCOMING"))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(beforeLoss, JsonCompareMode.STRICT));
        String approval = JsonPath.read(proposal, "$.boundaryRemoval.approval");
        move(lunch.longValue(), new MoveItineraryEntryRequest(TODAY, null, null, null, null, approval))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].alternativeId").isEmpty())
                .andExpect(jsonPath("$.alternatives").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(lunch.longValue()))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T11:15+02:00"));
    }

    @Test
    void onlyIfPassingByAttractionsCanJoinOrKeepMembershipThroughBoardEdits() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id IN (2, 3);
                """).executeUpdate();
        schedule(1, TODAY, "10:00");
        var candidate = new ScheduleAttractionRequest(4L, TODAY, "10:30", null, null);
        postSchedule(candidate).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.alternativePreview").doesNotExist());
        var mainGallery = schedule(4, TODAY, "12:00");
        var draft = new ScheduleAttractionRequest(2L, TODAY, "10:30", null, null);
        postSchedule(draft, zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var savedPaths = saved().andReturn().getResponse().getContentAsString();
        Number host = JsonPath.read(savedPaths, "$.days[0].entries[2].entryId");
        Number alternative = JsonPath.read(savedPaths, "$.days[0].entries[2].alternativeId");
        join(host.longValue(), new JoinItineraryAttractionRequest(3L, null, null, null))
                .andExpect(status().isNoContent());
        var meal = addMealOnEmptyDay(TOMORROW, "13:00", "Bistro", 40);
        putFact("/attractions/5/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        join(meal, new JoinItineraryAttractionRequest(5L, null, null, null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        var explanation = "Only If passing by attractions can be on an alternative path. "
                + "Move the attraction to the main path before changing its importance.";

        mockMvc.perform(put("/trips/1/attractions/3/must-visit").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateTripAttractionMustVisitRequest(true))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(explanation));
        mockMvc.perform(put("/trips/1/attractions/2/group").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(
                                new UpdateAttractionGroupRequest(TripAttractionGroupDTO.PRIMARY))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(explanation));
        move(mainGallery, new MoveItineraryEntryRequest(TODAY, null, null, null, alternative.longValue()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Only If passing by attractions can join an alternative, including each grouped attraction."));
        move(meal, new MoveItineraryEntryRequest(TOMORROW, null, null, null, alternative.longValue()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Only If passing by attractions can join an alternative, including each grouped attraction."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT))
                .andExpect(jsonPath("$.days[0].entries[2].groupedAttractions[0].name").value("Park"));
    }

    @Test
    void savesStayWithCheckInOnAlternativeAndCheckOutOnMainPath() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "10:00");
        var draft = new ScheduleAttractionRequest(2L, TODAY, "10:30", null, null);
        postSchedule(draft, zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        Number alternative = JsonPath.read(before, "$.days[0].entries[1].alternativeId");

        addStay(new CreateItineraryStayRequest(new ItineraryStayFields("Guesthouse", TODAY, 1, null, null, "Booking"),
                null, null, "09:00", null, alternative.longValue()))
                .andExpect(status().isNoContent());
        var response = saved().andExpect(jsonPath("$.days[0].entries[2].kind").value("CHECK_IN"))
                .andExpect(jsonPath("$.days[0].entries[2].alternativeId").value(alternative.longValue()))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T10:45+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].kind").value("CHECK_OUT"))
                .andExpect(jsonPath("$.days[1].entries[0].alternativeId").doesNotExist())
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T09:00+02:00"))
                .andReturn().getResponse().getContentAsString();
        assertThat((Object) JsonPath.read(response, "$.days[0].entries[2].stay"))
                .isEqualTo(JsonPath.read(response, "$.days[1].entries[0].stay"));
    }

    @Test
    void requestingAnUnavailableAlternativeCannotSucceedAsAMainPathEdit() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 60, visit_duration_max_minutes = 60 WHERE attraction_id = 1;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false,
                    visit_duration_min_minutes = 15, visit_duration_max_minutes = 15 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "09:00");
        var garden = schedule(2, TODAY, "10:30");
        var start = new UpdateItineraryEntryStartRequest("10:30");
        var before = saved().andReturn().getResponse().getContentAsString();
        var request = put(ITINERARY + "/entries/{id}/start", garden).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(start));

        mockMvc.perform(request.headers(zoneReviewHeader("create-alternative")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The alternative proposal changed. Refresh the itinerary and review the new position."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT))
                .andExpect(jsonPath("$.days[0].entries[*].alternativeId").isEmpty());
    }

    @Test
    void aStayRequestsBothActualStartsAndIsSavedOnlyWithBothIntervalsAcrossDst() throws Exception {
        var arrival = LocalDate.of(2027, 3, 27);
        seedTrip(arrival, arrival.plusDays(3));
        var twoNights = new ItineraryStayFields("Hotel Danube", arrival, 2, null, null, "Booking under Ana");
        addStay(new CreateItineraryStayRequest(twoNights, null, null, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Enter the required timing details to add this stay."))
                .andExpect(jsonPath("$.schedulingInputs.requiredInputs",
                        contains("CHECK_IN_START", "CHECK_OUT_START", "TIME_ZONE")));

        var oneNight = new ItineraryStayFields("Hotel Danube", arrival, 1, "15:00", "11:00", null);
        addStay(new CreateItineraryStayRequest(oneNight, null, "18:30", "02:30", "Europe/Belgrade"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "That start clock does not occur in Europe/Belgrade on this date. Choose another time."));
        saved().andExpect(jsonPath("$.days[*].entries[*]").isEmpty())
                .andExpect(jsonPath("$.timeZone").doesNotExist());

        addStay(new CreateItineraryStayRequest(twoNights, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        var response = saved().andExpect(jsonPath("$.days[*].entries[*].kind", contains("CHECK_IN", "CHECK_OUT")))
                .andExpect(jsonPath("$.days[0].entries[0].name").value("Hotel Danube"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-27T18:30+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-27T18:45+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.end").value("2027-03-29T09:15+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.days[2].entries[0].stay.nights").value(2))
                .andExpect(jsonPath("$.days[2].entries[0].stay.note").value("Booking under Ana"))
                .andExpect(jsonPath("$.days[2].entries[0].stay.checkInFrom").doesNotExist())
                .andExpect(jsonPath("$.days[2].entries[0].stay.checkOutBy").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        assertThat((Object) JsonPath.read(response, "$.days[0].entries[0].stay"))
                .isEqualTo(JsonPath.read(response, "$.days[2].entries[0].stay"));
    }

    @Test
    void movingAStayToEmptyDatesKeepsBothUnlockedClocksAndRequiresOneConfirmation() throws Exception {
        var firstDate = LocalDate.of(2027, 3, 26);
        seedTrip(firstDate, firstDate.plusDays(7));
        var arrival = firstDate.plusDays(4);
        var stay = new ItineraryStayFields("Hotel Danube", arrival, 2, "15:00", "11:00", "Booking under Ana");
        addStay(new CreateItineraryStayRequest(stay, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        int stayId = JsonPath.read(before, "$.days[4].entries[0].stay.stayId");
        int checkIn = JsonPath.read(before, "$.days[4].entries[0].entryId");
        int checkOut = JsonPath.read(before, "$.days[6].entries[0].entryId");
        var replacement = new ItineraryStayFields("Hotel Danube", firstDate.plusDays(1), 1,
                "15:00", "11:00", "Booking under Ana");
        var edit = new UpdateItineraryStayRequest(replacement, null, null, "Ask at reception", "Return the key");

        var preview = editStay(stayId, edit, HttpHeaders.EMPTY).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the linked stay changes."))
                .andExpect(jsonPath("$.stayPreview.entries[*].entryId", contains(checkIn, checkOut)))
                .andExpect(jsonPath("$.stayPreview.entries[*].after.start",
                        contains("2027-03-27T18:30+01:00", "2027-03-28T09:00+02:00")))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        editStay(stayId, edit, zoneReviewHeader(JsonPath.read(preview, "$.stayPreview.approval")))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[*].entries[*].entryId", contains(checkIn, checkOut)))
                .andExpect(jsonPath("$.days[1].entries[0].stay.stayId").value(stayId))
                .andExpect(jsonPath("$.days[1].entries[0].stay.nights").value(1))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-27T18:30+01:00"))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.days[1].entries[0].note").value("Ask at reception"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2027-03-28T09:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.days[2].entries[0].note").value("Return the key"));
    }

    @Test
    void occupiedNightsNameTheConflictAndARetryDoesNotDuplicateTheStay() throws Exception {
        seedTrip(TODAY, TODAY.plusDays(4));
        var hotel = new ItineraryStayFields("Hotel Danube", TODAY, 2, null, null, null);
        var request = new CreateItineraryStayRequest(hotel, null, "18:30", "09:00", "Europe/Belgrade");
        addStay(request).andExpect(status().isNoContent());
        var savedStay = saved().andReturn().getResponse().getContentAsString();

        addStay(request).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The night of 2027-03-29 is already covered by \"Hotel Danube\". Edit or remove that stay first."));
        var overlap = new ItineraryStayFields("Guesthouse", TOMORROW, 1, null, null, null);
        addStay(new CreateItineraryStayRequest(overlap, null, null, null, null)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The night of 2027-03-30 is already covered by \"Hotel Danube\". Edit or remove that stay first."));
        saved().andExpect(content().json(savedStay, JsonCompareMode.STRICT));

        var next = new ItineraryStayFields("Guesthouse", TODAY.plusDays(2), 1, "15:00", "11:00", null);
        addStay(new CreateItineraryStayRequest(next, null, null, "10:00", null)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[2].entries[*].kind", contains("CHECK_OUT", "CHECK_IN")))
                .andExpect(jsonPath("$.days[2].entries[1].timing.start").value("2027-03-31T09:15+02:00"))
                .andExpect(jsonPath("$.days[2].entries[1].stay.checkInFrom").value("15:00"))
                .andExpect(jsonPath("$.days[2].entries[1].stay.checkOutBy").value("11:00"));
    }

    @ParameterizedTest
    @CsvSource(value = {
            "2027-03-28|1|09:00|There is no itinerary day for 2027-03-28. Choose another day.",
            "2027-03-29|2|09:00|Check-out for \"Hotel Danube\" must be on or before the last trip date, 2027-03-30.",
            "2027-03-29|1|23:55|Hotel Danube would end after the trip, which ends on 2027-03-30.",
            "2027-03-29|0|09:00|{stay.wholeNights = enter a positive whole number of nights}"
    }, delimiter = '|')
    void rejectsStayDatesOrNightCountsThatCannotFit(LocalDate arrival, int nights, String checkOut, String message)
            throws Exception {
        seedTrip();
        var stay = new ItineraryStayFields("Hotel Danube", arrival, nights, null, null, null);
        addStay(new CreateItineraryStayRequest(stay, null, "18:30", checkOut, "Europe/Belgrade"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        saved().andExpect(jsonPath("$.days[*].entries[*]").isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"1.0", "1.5", "2147483648"})
    void rejectsInvalidJsonNightCounts(String nights) throws Exception {
        seedTrip();
        var stay = Map.of("name", "Hotel Danube", "arrivalDate", TODAY, "nights", new BigDecimal(nights));

        addStay(Map.of("stay", stay, "checkInStart", "18:30", "checkOutStart", "09:00", "timeZone", "Europe/Belgrade"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Request body must contain valid JSON with the expected field types."));
        saved().andExpect(jsonPath("$.days[*].entries[*]").isEmpty());
    }

    @Test
    void proposesBothMainPathPositionsAndLetsTheUserReviewDifferentPositions() throws Exception {
        seedTrip(TODAY, TODAY.plusDays(5));
        var original = new ItineraryStayFields("Hotel Danube", TODAY, 1, null, null, null);
        addStay(new CreateItineraryStayRequest(original, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent());
        var newArrival = TODAY.plusDays(3);
        var newDeparture = newArrival.plusDays(1);
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(30, 30));
        schedule(1, newArrival, "09:00");
        var garden = schedule(2, newArrival, "11:00");
        var park = schedule(3, newDeparture, "10:00");
        var before = saved().andReturn().getResponse().getContentAsString();
        int stayId = JsonPath.read(before, "$.days[0].entries[0].stay.stayId");
        var newDates = new ItineraryStayFields("Hotel Danube", newArrival, 1, null, null, null);
        var defaults = new UpdateItineraryStayRequest(newDates, null, null, null, null);
        var firstProposal = editStay(stayId, defaults, HttpHeaders.EMPTY).andExpect(status().isConflict())
                .andExpect(jsonPath("$.stayPreview.entries[*].after.start",
                        contains("2027-04-01T11:30+02:00", "2027-04-02T09:45+02:00")))
                .andReturn().getResponse().getContentAsString();

        var selected = new UpdateItineraryStayRequest(newDates, new UpdateItineraryStayRequest.Position(garden),
                new UpdateItineraryStayRequest.Position(null), null, null);
        var newProposal = editStay(stayId, selected, zoneReviewHeader(JsonPath.read(firstProposal, "$.stayPreview.approval")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.stayPreview.entries[*].after.start",
                        contains("2027-04-01T09:30+02:00", "2027-04-02T10:30+02:00")))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        editStay(stayId, selected, zoneReviewHeader(JsonPath.read(newProposal, "$.stayPreview.approval")))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[3].entries[1].kind").value("CHECK_IN"))
                .andExpect(jsonPath("$.days[3].entries[2].entryId").value(garden))
                .andExpect(jsonPath("$.days[4].entries[0].entryId").value(park))
                .andExpect(jsonPath("$.days[4].entries[1].kind").value("CHECK_OUT"));
    }

    @Test
    void aFixedStayStartKeepsItsClockAndCanPushAnUnlockedEntryAtThatClock() throws Exception {
        seedTrip(TODAY, TODAY.plusDays(5));
        var original = new ItineraryStayFields("Hotel Danube", TODAY, 1, null, null, null);
        addStay(new CreateItineraryStayRequest(original, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        int stayId = JsonPath.read(initial, "$.days[0].entries[0].stay.stayId");
        int checkIn = JsonPath.read(initial, "$.days[0].entries[0].entryId");
        lock(checkIn);
        putFact(ITINERARY + "/entries/" + checkIn + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(20)));
        var newArrival = TODAY.plusDays(3);
        var market = schedule(1, newArrival, "18:30");
        var moved = new ItineraryStayFields("Hotel Danube", newArrival, 1, null, null, null);
        var edit = new UpdateItineraryStayRequest(moved, null, null, null, null);

        var preview = editStay(stayId, edit, HttpHeaders.EMPTY).andExpect(status().isConflict())
                .andExpect(jsonPath("$.stayPreview.entries[?(@.entryId == " + market + ")].after.start",
                        contains("2027-04-01T18:50+02:00")))
                .andReturn().getResponse().getContentAsString();
        editStay(stayId, edit, zoneReviewHeader(JsonPath.read(preview, "$.stayPreview.approval")))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[3].entries[*].entryId", contains(checkIn, Math.toIntExact(market))))
                .andExpect(jsonPath("$.days[3].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[3].entries[0].timing.start").value("2027-04-01T18:30+02:00"))
                .andExpect(jsonPath("$.days[3].entries[0].timing.end").value("2027-04-01T18:50+02:00"))
                .andExpect(jsonPath("$.days[3].entries[1].timing.start").value("2027-04-01T18:50+02:00"));
    }

    @Test
    void aJourneyBetweenEndpointsBlocksCreatingOrMovingAStay() throws Exception {
        seedTrip(TODAY, TODAY.plusDays(4));
        addJourney(TODAY.plusDays(2), "12:00", "Europe/Belgrade", "Europe/Lisbon", 180);
        var acrossJourney = new ItineraryStayFields("Hotel Danube", TOMORROW, 2, null, null, null);
        addStay(new CreateItineraryStayRequest(acrossJourney, null, "18:30", "09:00", null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Check-in and check-out for \"Hotel Danube\" must be in the same time zone."));
        saved().andExpect(jsonPath("$.days[*].entries[*].kind", contains("TRANSPORT")));

        var beforeJourney = new ItineraryStayFields("Hotel Danube", TODAY, 1, null, null, null);
        addStay(new CreateItineraryStayRequest(beforeJourney, null, "18:30", "09:00", null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        int stayId = JsonPath.read(before, "$.days[0].entries[0].stay.stayId");
        editStay(stayId, new UpdateItineraryStayRequest(acrossJourney, null, null, null, null), HttpHeaders.EMPTY)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Check-in and check-out for \"Hotel Danube\" must be in the same time zone."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aStayEndpointCanReorderOnItsDayButCannotCrossAZoningJourney() throws Exception {
        seedTrip(TODAY, TODAY.plusDays(2));
        var journey = addJourney(TODAY.plusDays(2), "10:00", "Europe/Belgrade", "Europe/Lisbon", 180);
        var stay = new ItineraryStayFields("Hotel Danube", TODAY, 2, null, null, null);
        addStay(new CreateItineraryStayRequest(stay, null, "18:30", null, null))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        int checkOut = JsonPath.read(initial, "$.days[2].entries[0].entryId");
        long garden = schedule(2, TODAY.plusDays(2), "08:00");

        move(checkOut, TODAY.plusDays(2), garden).andExpect(status().isNoContent());
        var reordered = saved().andExpect(jsonPath("$.days[2].entries[*].entryId",
                        contains(checkOut, (int) garden, (int) journey)))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2027-03-31T07:45+02:00"))
                .andExpect(jsonPath("$.days[2].entries[0].stay.nights").value(2))
                .andReturn().getResponse().getContentAsString();
        move(checkOut, TODAY.plusDays(2), null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Check-in and check-out for \"Hotel Danube\" must be in the same time zone."));
        saved().andExpect(content().json(reordered, JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @EnumSource(value = ItineraryItemKind.class, names = {"CHECK_IN", "CHECK_OUT"})
    void removingEitherEndpointConfirmsTheWholeStayItsNotesAndBothDaysTransfers(ItineraryItemKind endpoint) throws Exception {
        seedTrip();
        var stay = new ItineraryStayFields("Hotel Danube", TODAY, 1, null, null, "Booking under Ana");
        addStay(new CreateItineraryStayRequest(stay, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent());
        var initial = saved().andReturn().getResponse().getContentAsString();
        int stayId = JsonPath.read(initial, "$.days[0].entries[0].stay.stayId");
        int checkIn = JsonPath.read(initial, "$.days[0].entries[0].entryId");
        int checkOut = JsonPath.read(initial, "$.days[1].entries[0].entryId");
        List<Integer> selectedEntries = JsonPath.read(initial, "$.days[*].entries[?(@.kind == '" + endpoint + "')].entryId");
        int selected = selectedEntries.getFirst();
        editStay(stayId, new UpdateItineraryStayRequest(stay, null, null, "Ask at reception", "Return the key"),
                HttpHeaders.EMPTY).andExpect(status().isNoContent());
        var market = schedule(1, TODAY, "16:00");
        var garden = schedule(2, TOMORROW, "11:00");
        putTransfer(market, checkIn, new UpdateItineraryTransferRequest(TransferMode.WALKING, BigDecimal.TEN, "Via the bridge"))
                .andExpect(status().isNoContent());
        putTransfer(checkOut, garden, walking(0)).andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        var preview = remove(selected).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the linked stay changes."))
                .andExpect(jsonPath("$.stayPreview.removedNotes.stay").value("Booking under Ana"))
                .andExpect(jsonPath("$.stayPreview.removedNotes.checkIn").value("Ask at reception"))
                .andExpect(jsonPath("$.stayPreview.removedNotes.checkOut").value("Return the key"))
                .andExpect(jsonPath("$.stayPreview.transfersToRemove[*].transfer.steps[0].minutes", contains(10, 0)))
                .andExpect(jsonPath("$.stayPreview.transfersToRemove[0].transfer.note").value("Via the bridge"))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(delete(ITINERARY + "/entries/{entryId}", selected).header("x-api-version", "1")
                        .headers(zoneReviewHeader(JsonPath.read(preview, "$.stayPreview.approval"))))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[*].entries[*].attractionId", contains(1, 2)))
                .andExpect(jsonPath("$.days[*].entries[*].stay").isEmpty())
                .andExpect(jsonPath("$.days[*].entries[*].outgoingTransfer").isEmpty())
                .andExpect(jsonPath("$.changeNotices[?(@.subject == 'Stay: Hotel Danube')].reasons[0]", contains("ENTRY_REMOVED")));
    }

    @Test
    void stayEditsInvalidateAReviewedItineraryAndTheLatestCheckContext() throws Exception {
        seedTrip();
        var stay = new ItineraryStayFields("Hotel Danube", TODAY, 1, null, null, null);
        addStay(new CreateItineraryStayRequest(stay, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent());
        var response = saved().andReturn().getResponse().getContentAsString();
        int stayId = JsonPath.read(response, "$.days[0].entries[0].stay.stayId");
        int checkIn = JsonPath.read(response, "$.days[0].entries[0].entryId");
        checkItinerary();
        lock(checkIn);
        putFact(ITINERARY + "/entries/" + checkIn + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.ONE));
        move(checkIn, TOMORROW, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Use Edit stay to change the dates of its check-in or check-out."));
        var booking = new ItineraryStayFields("Hotel Danube", TODAY, 1, "17:00", null, "Booking under Ana");
        editStay(stayId, new UpdateItineraryStayRequest(booking, null, null, null, "Return the key"), HttpHeaders.EMPTY)
                .andExpect(status().isNoContent());
        var staleCheck = readCheckRequest();
        var correctedPolicy = new ItineraryStayFields("Hotel Danube", TODAY, 1, "15:00", null, "Booking under Ana");
        editStay(stayId, new UpdateItineraryStayRequest(correctedPolicy, null, null, null, "Return the key"), HttpHeaders.EMPTY)
                .andExpect(status().isNoContent());

        submitCheck(staleCheck).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T18:31+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].stay.checkInFrom").value("15:00"))
                .andExpect(jsonPath("$.days[1].entries[0].note").value("Return the key"))
                .andExpect(jsonPath("$.changeNotices[0].reasons",
                        contains("PLANNED_LENGTH_CHANGED", "FIXED_START_CHANGED", "TYPED_ITEM_CHANGED")))
                .andExpect(jsonPath("$.changeNotices[1].reasons", contains("TYPED_ITEM_CHANGED")));
    }

    @Test
    void shorteningCannotCutAStayAndWholeTripShiftRetainsItsNightsAndEndpoints() throws Exception {
        var start = LocalDate.of(2027, 3, 26);
        var end = start.plusDays(3);
        seedTrip(start, end);
        var stay = new ItineraryStayFields("Hotel Danube", start.plusDays(1), 2, "15:00", "11:00", "Booking under Ana");
        addStay(new CreateItineraryStayRequest(stay, null, "18:30", "09:00", "Europe/Belgrade"))
                .andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();
        int checkIn = JsonPath.read(before, "$.days[1].entries[0].entryId");
        int checkOut = JsonPath.read(before, "$.days[3].entries[0].entryId");
        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", start.toString()).param("toDate", start.plusDays(1).toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[*].content", contains("Check-out: Hotel Danube")));
        var shorter = new UpdateTripRangeRequest(start, start.plusDays(1));
        mockMvc.perform(put("/trips/1/range").header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(shorter))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary entry \"Check-out: Hotel Danube\" uses 2027-03-29. Keep that date or move or edit the entry first."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var newStart = start.plusDays(1);
        var newEnd = end.plusDays(1);
        var preview = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", newStart.toString()).param("toDate", newEnd.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers").isEmpty())
                .andExpect(jsonPath("$.movedDays[*].entries[*].entryId", contains(checkIn, checkOut)))
                .andReturn().getResponse().getContentAsString();
        putFact("/trips/1/range", new UpdateTripRangeRequest(newStart, newEnd, null, null, null,
                JsonPath.read(preview, "$.confirmation")));
        saved().andExpect(jsonPath("$.days[*].entries[*].entryId", contains(checkIn, checkOut)))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-28T18:30+02:00"))
                .andExpect(jsonPath("$.days[3].entries[0].timing.start").value("2027-03-30T09:00+02:00"))
                .andExpect(jsonPath("$.days[3].entries[0].stay.nights").value(2))
                .andExpect(jsonPath("$.days[3].entries[0].stay.note").value("Booking under Ana"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void addingAOneMinuteOtherItemReopensWithItsOwnNameClockLockAndNote() throws Exception {
        seedTrip();
        checkItinerary();

        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect keys", BigDecimal.ONE, true, "Ring the bell.\nUse the side door."), null))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        saved().andExpect(jsonPath("$.timeZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.days[0].entries[0].kind").value("OTHER"))
                .andExpect(jsonPath("$.days[0].entries[0].name").value("Collect keys"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:01+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].note").value("Ring the bell.\nUse the side door."))
                .andExpect(jsonPath("$.days[0].entries[0].attractionId").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].warnings").isEmpty())
                .andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Collect keys"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("TYPED_ITEM_ADDED")));
    }

    @Test
    void overnightVisitCountsOnlyOnItsStartDayWhileItsContinuationBoundsFreeTime() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 120, visit_duration_max_minutes = 120 WHERE attraction_id = 1;
                UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id = 2;
                """).executeUpdate();
        schedule(1, TODAY, "23:00");

        saved().andExpect(jsonPath("$.days[0].statistics.sightseeingMinutes").value(120))
                .andExpect(jsonPath("$.days[1].statistics.sightseeingMinutes").value(0))
                .andExpect(jsonPath("$.days[1].statistics.freeMinutes").value(0));

        schedule(2, TOMORROW, "02:30");
        saved().andExpect(jsonPath("$.days[0].statistics.sightseeingMinutes").value(120))
                .andExpect(jsonPath("$.days[1].statistics.sightseeingMinutes").value(30))
                .andExpect(jsonPath("$.days[1].statistics.freeMinutes").value(90));
    }

    @Test
    void dayStatisticsCountOverlappingSightsOnceAndKeepMealAndCategoryDetailsSeparate() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE attraction SET category = (CASE id WHEN 1 THEN 'HISTORIC_SITE' WHEN 2 THEN 'PARK'
                    WHEN 3 THEN 'ART_MUSEUM' ELSE 'EATERY' END) WHERE id BETWEEN 1 AND 5;
                UPDATE trip_attraction item SET visit_duration_min_minutes = lengths.duration,
                    visit_duration_max_minutes = lengths.duration
                FROM (VALUES (1, 60), (2, 15), (3, 60), (4, 30), (5, 5)) AS lengths(id, duration)
                WHERE item.attraction_id = lengths.id;
                UPDATE trip_attraction SET attraction_group = 'SECONDARY', must_visit = false WHERE attraction_id = 3;
                """).executeUpdate();
        var market = schedule(1, TODAY, "09:00");
        join(market, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(market, new JoinItineraryAttractionRequest(5L, null, null, null)).andExpect(status().isNoContent());
        schedule(4, TODAY, "11:15");

        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "10:00", null, null), zoneReviewHeader("create-alternative"))
                .andExpect(status().isNoContent());
        Number park = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[2].entryId");
        addItem(new AddItineraryItemRequest(TODAY, null, null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Breakfast", BigDecimal.valueOf(15), false, null), null, null, park.longValue()))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].statistics.sightseeingMinutes").value(120))
                .andExpect(jsonPath("$.days[0].statistics.freeMinutes").value(55))
                .andExpect(jsonPath("$.days[0].statistics.mealMinutes").value(45))
                .andExpect(jsonPath("$.days[0].statistics.attractionTypes[*].category",
                        contains("HISTORIC_SITE", "ART_MUSEUM", "PARK")))
                .andExpect(jsonPath("$.days[0].statistics.attractionTypes[*].count", contains(1, 1, 1)))
                .andExpect(jsonPath("$.days[0].statistics.meals[*].name", contains("Lookout", "Breakfast", "Gallery")))
                .andExpect(jsonPath("$.days[0].statistics.meals[0].hostName").value("Market"));
    }

    @Test
    void stayEndpointsAndOtherItemsUseTimeWithoutBecomingRestOrRides() throws Exception {
        seedTrip();
        addStay(new CreateItineraryStayRequest(new ItineraryStayFields("Guesthouse", TODAY, 1, null, null, null),
                null, "15:00", "09:00", "Europe/Belgrade")).andExpect(status().isNoContent());
        Number checkIn = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[0].entryId");
        addItem(new AddItineraryItemRequest(TODAY, checkIn.longValue(), null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect keys", BigDecimal.valueOf(15), false, null), null))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[*].statistics.sightseeingMinutes", contains(0, 0)))
                .andExpect(jsonPath("$.days[*].statistics.walkingMinutes", contains(0, 0)))
                .andExpect(jsonPath("$.days[*].statistics.rideMinutes", contains(0, 0)))
                .andExpect(jsonPath("$.days[*].statistics.mealMinutes", contains(0, 0)))
                .andExpect(jsonPath("$.days[*].statistics.meals[*]").isEmpty())
                .andExpect(jsonPath("$.days[*].statistics.freeMinutes", contains(0, 0)));
    }

    @Test
    void overnightTransportReopensOnItsDepartureDateWithOneElapsedInterval() throws Exception {
        seedTrip();

        addItem(new AddItineraryItemRequest(TODAY, null, "23:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(new TransportRouteDTO(TransportMode.TRAIN, "Belgrade", "Bar"),
                BigDecimal.valueOf(180), false, "Carriage 4\nBooking ABC123")))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        saved().andExpect(jsonPath("$.days[0].entries.length()").value(1))
                .andExpect(jsonPath("$.days[0].entries[0].kind").value("TRANSPORT"))
                .andExpect(jsonPath("$.days[0].entries[0].name").value("Belgrade \u2192 Bar"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.mode").value("TRAIN"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.origin").value("Belgrade"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.destination").value("Bar"))
                .andExpect(jsonPath("$.days[0].entries[0].note").value("Carriage 4\nBooking ABC123"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.zone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T23:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-30T02:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[*].statistics.rideMinutes", contains(180, 0)));

        postSchedule(new ScheduleAttractionRequest(1L, TOMORROW, "01:45", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("The chosen time overlaps another itinerary entry. Choose another start or day."));
        schedule(1, TOMORROW, "02:00");
        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", TODAY.toString()).param("toDate", TODAY.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[*].content", contains("Belgrade \u2192 Bar", "Market")));
    }

    @Test
    void orderedTransferStepsPushTheNextEntryAndCountEachModeSeparately() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30
                WHERE trip_id = 1 AND attraction_id = 1
                """).executeUpdate();
        var market = schedule(1, TODAY, "09:00");
        var garden = schedule(2, TODAY, "10:00");

        var transfer = new UpdateItineraryTransferRequest(List.of(
                new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.TEN, new BigDecimal("0.6")),
                new ItineraryTransferStepDTO(TransferMode.METRO, BigDecimal.valueOf(15), null),
                new ItineraryTransferStepDTO(TransferMode.BUS, BigDecimal.TEN, null),
                new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.TEN, null),
                new ItineraryTransferStepDTO(TransferMode.TRAM, BigDecimal.valueOf(20), null),
                new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.valueOf(3), BigDecimal.ZERO)),
                "Change at Central Station", null);
        putTransfer(market, garden, transfer)
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[*].mode",
                        contains("WALKING", "METRO", "BUS", "WALKING", "TRAM", "WALKING")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[*].minutes", contains(10, 15, 10, 10, 20, 3)))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].distanceKm").value(0.6))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[5].distanceKm").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.note").value("Change at Central Station"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T10:38+02:00"))
                .andExpect(jsonPath("$.days[0].statistics.walkingMinutes").value(23))
                .andExpect(jsonPath("$.days[0].statistics.walkingDistanceKm").value(1.35))
                .andExpect(jsonPath("$.days[0].statistics.rideMinutes").value(45))
                .andExpect(jsonPath("$.days[0].statistics.freeMinutes").value(0));
    }

    @Test
    void replacingATransferReordersRetainedStepsAndDiscardsExtraSteps() throws Exception {
        seedTrip();
        var market = schedule(1, TODAY, "09:00");
        var garden = schedule(2, TODAY, "13:00");
        var walk = new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.TEN, BigDecimal.ZERO);
        var bus = new ItineraryTransferStepDTO(TransferMode.BUS, BigDecimal.valueOf(15), new BigDecimal("2.5"));
        var tram = new ItineraryTransferStepDTO(TransferMode.TRAM, BigDecimal.valueOf(5), null);
        var original = new UpdateItineraryTransferRequest(List.of(walk, bus, tram), "Station exit", null);
        putTransfer(market, garden, original).andExpect(status().isNoContent());
        var checkBeforeReplacement = readCheckRequest();

        var replacement = new UpdateItineraryTransferRequest(List.of(bus, walk), "Other exit", null);
        putTransfer(market, garden, replacement).andExpect(status().isNoContent());

        var after = saved()
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[*].mode", contains("BUS", "WALKING")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[*].minutes", contains(15, 10)))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].distanceKm").value(2.5))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[1].distanceKm").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.note").value("Other exit"))
                .andReturn().getResponse().getContentAsString();
        submitCheck(checkBeforeReplacement).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));

        putTransfer(market, garden, replacement).andExpect(status().isNoContent());
        entityManager.flush();
        entityManager.createNativeQuery("SET CONSTRAINTS ALL IMMEDIATE").executeUpdate();
        saved().andExpect(content().json(after, JsonCompareMode.STRICT));
    }

    @Test
    void aSequenceThatCannotFitBeforeAFixedStartLeavesTheExistingTransferUntouched() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 30));
        var market = schedule(1, TODAY, "09:00");
        var garden = schedule(2, TODAY, "10:00");
        lock(garden);
        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        putTransfer(market, garden, new UpdateItineraryTransferRequest(List.of(
                new ItineraryTransferStepDTO(TransferMode.BUS, BigDecimal.valueOf(20), null),
                new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.valueOf(15), null)), null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The 35-minute transfer from Market to Garden does not fit. Adjust the transfer or the entry times."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void gettingAroundUsesMainPathTravelAndEstimatesOnlyUnmeasuredWalks() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 30, visit_duration_max_minutes = 30 WHERE attraction_id IN (1, 2, 3);
                """).executeUpdate();
        var market = schedule(1, TODAY, "09:00");
        var garden = schedule(2, TODAY, "10:00");
        var park = schedule(3, TODAY, "11:00");
        putTransfer(market, garden, walking(20)).andExpect(status().isNoContent());
        putTransfer(garden, park, new UpdateItineraryTransferRequest(TransferMode.BUS, BigDecimal.TEN, null))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].distanceKm").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].statistics.walkingDistanceKm").value(1.5))
                .andExpect(jsonPath("$.days[0].statistics.walkingDistanceEstimated").value(true))
                .andExpect(jsonPath("$.days[0].statistics.walkingMinutes").value(20))
                .andExpect(jsonPath("$.days[0].statistics.rideMinutes").value(10))
                .andExpect(jsonPath("$.days[0].statistics.freeMinutes").value(30));

        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                TransferMode.WALKING, BigDecimal.valueOf(20), null, null, BigDecimal.ZERO))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].distanceKm").value(0))
                .andExpect(jsonPath("$.days[0].statistics.walkingDistanceKm").value(0))
                .andExpect(jsonPath("$.days[0].statistics.walkingDistanceEstimated").value(false))
                .andExpect(jsonPath("$.days[0].statistics.walkingMinutes").value(20));
        var beforeDistanceEdit = readCheckRequest();

        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                TransferMode.WALKING, BigDecimal.valueOf(20), null, null, new BigDecimal("1.234")))
                .andExpect(status().isNoContent());
        submitCheck(beforeDistanceEdit).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        saved().andExpect(jsonPath("$.days[0].statistics.walkingDistanceKm").value(1.234))
                .andExpect(jsonPath("$.days[0].statistics.walkingDistanceEstimated").value(false))
                .andExpect(jsonPath("$.days[0].statistics.freeMinutes").value(30));
    }

    @Test
    void aJourneyUsesTheChosenArrivalZoneAndSavesOnlyAfterConfirmation() throws Exception {
        var date = LocalDate.parse("2026-11-10");
        seedTrip(date, date.plusDays(2));
        var route = new TransportRouteDTO(TransportMode.FLIGHT, "Belgrade", "Lisbon", "Europe/Lisbon");
        var arrival = new UpdateItineraryEntryEndRequest(date, "23:00");
        var request = new AddItineraryItemRequest(date, null, "21:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, null, false, null, arrival));
        var preview = requiresZoneReview(addItem(request))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value("2026-11-10T21:00+01:00"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.end").value("2026-11-10T23:00Z"))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty());

        String approval = JsonPath.read(preview, "$.zonePreview.approval");
        mockMvc.perform(post(ITINERARY + "/items").header("x-api-version", "1")
                        .header("x-itinerary-zone-review", approval)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.zone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2026-11-10T21:00+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2026-11-10T23:00Z"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.destinationZone").value("Europe/Lisbon"))
                .andExpect(jsonPath("$.days[1].entries").isEmpty());
    }

    @Test
    void shiftingAnOvernightJourneyRecalculatesItsArrivalAndPreservesTheFollowingLocalClock() throws Exception {
        var departure = LocalDate.of(2027, 3, 26);
        var arrival = departure.plusDays(1);
        var newArrival = arrival.plusDays(1);
        seedTrip(departure, arrival);
        var journey = addJourney(departure, "23:00", "Europe/Belgrade", "Europe/Lisbon", 180);
        var market = schedule(1, arrival, "02:30");
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        var preview = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", arrival.toString()).param("toDate", newArrival.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers").isEmpty())
                .andExpect(jsonPath("$.movedDays[0].entries[0].entryId").value(journey))
                .andExpect(jsonPath("$.movedDays[0].entries[0].previousEnd").value("2027-03-27T01:00Z"))
                .andExpect(jsonPath("$.movedDays[0].entries[0].start").value("2027-03-27T23:00+01:00"))
                .andExpect(jsonPath("$.movedDays[0].entries[0].end").value("2027-03-28T02:00+01:00"))
                .andExpect(jsonPath("$.movedDays[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.movedDays[1].entries[0].timeZone").value("Europe/Lisbon"))
                .andExpect(jsonPath("$.movedDays[1].entries[0].start").value("2027-03-28T02:30+01:00"))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        String confirmation = JsonPath.read(preview, "$.confirmation");
        var shift = new UpdateTripRangeRequest(arrival, newArrival, null, null, null, confirmation);
        putFact("/trips/1/range", shift);

        saved().andExpect(jsonPath("$.days[*].date", contains("2027-03-27", "2027-03-28")))
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(journey))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-28T02:00+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.destinationZone").value("Europe/Lisbon"))
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-28T02:30+01:00"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void shiftingACheckedStayShowsItsNewArrivalOnBothMovedDays() throws Exception {
        var departure = TODAY.plusDays(2);
        seedTrip(TODAY, departure);
        var booking = new ItineraryStayFields("Guesthouse", TODAY, 2, "15:00", "10:00", null);
        addStay(new CreateItineraryStayRequest(booking, null, "18:30", "09:00", "Europe/Rome"))
                .andExpect(status().isNoContent());
        checkItinerary();
        entityManager.clear();
        var newDeparture = departure.plusDays(1);
        var preview = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", TOMORROW.toString()).param("toDate", newDeparture.toString()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        putFact("/trips/1/range", new UpdateTripRangeRequest(TOMORROW, newDeparture, null, null, null,
                JsonPath.read(preview, "$.confirmation")));

        saved().andExpect(jsonPath("$.days[*].move.stayChanges[*].name", contains("Guesthouse", "Guesthouse")))
                .andExpect(jsonPath("$.days[*].move.stayChanges[*].previousArrival", contains(TODAY.toString(), TODAY.toString())))
                .andExpect(jsonPath("$.days[*].move.stayChanges[*].arrival", contains(TOMORROW.toString(), TOMORROW.toString())))
                .andExpect(jsonPath("$.days[*].move.stayChanges[*].nights", contains(2, 2)));
    }

    @Test
    void shiftingAcrossAZoneChangeCannotPutAnEntryBeforeItsJourney() throws Exception {
        var first = LocalDate.of(2027, 3, 12);
        var second = first.plusDays(1);
        seedTrip(first, second);
        addJourney(second, "00:30", "Europe/Belgrade", "America/Los_Angeles", 15);
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(5, 5));
        postSchedule(new ScheduleAttractionRequest(1L, first, "15:50", null, null, "-08:00"))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2027-03-14").param("toDate", "2027-03-15"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movedDays[0].entries[0].start").value("2027-03-14T15:50-07:00"))
                .andExpect(jsonPath("$.movedDays[1].entries[0].start").value("2027-03-15T00:30+01:00"))
                .andExpect(jsonPath("$.blockers[0].date").value("2027-03-14"))
                .andExpect(jsonPath("$.blockers[0].kind").value("ZONE_POSITION"))
                .andExpect(jsonPath("$.blockers[0].content").value("Market"))
                .andExpect(jsonPath("$.confirmation").doesNotExist());
        var shift = new UpdateTripRangeRequest(LocalDate.of(2027, 3, 14), LocalDate.of(2027, 3, 15));
        mockMvc.perform(put("/trips/1/range").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(shift)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "On 2027-03-14, Market would start outside its inherited time zone. Edit the itinerary or choose different dates."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void eachFlightOnARoundTripChangesOnlyTheAttractionsInItsPartOfTheItinerary() throws Exception {
        var outbound = LocalDate.parse("2026-11-10");
        var lisbon = outbound.plusDays(1);
        var onward = outbound.plusDays(2);
        var newYork = outbound.plusDays(3);
        var homebound = outbound.plusDays(4);
        seedTrip(outbound, homebound.plusDays(1));
        schedule(1, lisbon, "09:00");
        schedule(2, lisbon, "11:00");
        schedule(3, lisbon, "14:00");
        schedule(4, newYork, "10:00");
        schedule(5, newYork, "13:00");

        var lisbonEntries = "$.days[1].entries[*]['attractionId','name','timing']";
        var newYorkEntries = "$.days[3].entries[*]['attractionId','name','timing']";
        saved().andExpect(jsonPath(lisbonEntries, contains(
                        attractionTiming(1, "Market", "Europe/Belgrade", "2026-11-11T09:00+01:00", "2026-11-11T10:30+01:00"),
                        attractionTiming(2, "Garden", "Europe/Belgrade", "2026-11-11T11:00+01:00", "2026-11-11T12:30+01:00"),
                        attractionTiming(3, "Park", "Europe/Belgrade", "2026-11-11T14:00+01:00", "2026-11-11T15:30+01:00"))))
                .andExpect(jsonPath(newYorkEntries, contains(
                        attractionTiming(4, "Gallery", "Europe/Belgrade", "2026-11-13T10:00+01:00", "2026-11-13T11:30+01:00"),
                        attractionTiming(5, "Lookout", "Europe/Belgrade", "2026-11-13T13:00+01:00", "2026-11-13T14:30+01:00"))));

        // Save the onward flight first so it is already a zone boundary when the outbound flight is added.
        addJourneyAndReload(onward, "12:00", null,
                new TransportRouteDTO(TransportMode.FLIGHT, "Lisbon", "New York", "America/New_York"), 480)
                .andExpect(jsonPath(lisbonEntries, contains(
                        attractionTiming(1, "Market", "Europe/Belgrade", "2026-11-11T09:00+01:00", "2026-11-11T10:30+01:00"),
                        attractionTiming(2, "Garden", "Europe/Belgrade", "2026-11-11T11:00+01:00", "2026-11-11T12:30+01:00"),
                        attractionTiming(3, "Park", "Europe/Belgrade", "2026-11-11T14:00+01:00", "2026-11-11T15:30+01:00"))))
                .andExpect(jsonPath(newYorkEntries, contains(
                        attractionTiming(4, "Gallery", "America/New_York", "2026-11-13T10:00-05:00", "2026-11-13T11:30-05:00"),
                        attractionTiming(5, "Lookout", "America/New_York", "2026-11-13T13:00-05:00", "2026-11-13T14:30-05:00"))));

        addJourneyAndReload(outbound, "08:00", null,
                new TransportRouteDTO(TransportMode.FLIGHT, "Belgrade", "Lisbon", "Europe/Lisbon"), 180)
                .andExpect(jsonPath(lisbonEntries, contains(
                        attractionTiming(1, "Market", "Europe/Lisbon", "2026-11-11T09:00Z", "2026-11-11T10:30Z"),
                        attractionTiming(2, "Garden", "Europe/Lisbon", "2026-11-11T11:00Z", "2026-11-11T12:30Z"),
                        attractionTiming(3, "Park", "Europe/Lisbon", "2026-11-11T14:00Z", "2026-11-11T15:30Z"))))
                .andExpect(jsonPath(newYorkEntries, contains(
                        attractionTiming(4, "Gallery", "America/New_York", "2026-11-13T10:00-05:00", "2026-11-13T11:30-05:00"),
                        attractionTiming(5, "Lookout", "America/New_York", "2026-11-13T13:00-05:00", "2026-11-13T14:30-05:00"))))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2026-11-12T12:00Z"));

        addJourneyAndReload(homebound, "18:00", null,
                new TransportRouteDTO(TransportMode.FLIGHT, "New York", "Belgrade", "Europe/Belgrade"), 540)
                .andExpect(jsonPath("$.days[*].entries[*].name", contains("Belgrade \u2192 Lisbon", "Market", "Garden", "Park",
                        "Lisbon \u2192 New York", "Gallery", "Lookout", "New York \u2192 Belgrade")))
                .andExpect(jsonPath(lisbonEntries, contains(
                        attractionTiming(1, "Market", "Europe/Lisbon", "2026-11-11T09:00Z", "2026-11-11T10:30Z"),
                        attractionTiming(2, "Garden", "Europe/Lisbon", "2026-11-11T11:00Z", "2026-11-11T12:30Z"),
                        attractionTiming(3, "Park", "Europe/Lisbon", "2026-11-11T14:00Z", "2026-11-11T15:30Z"))))
                .andExpect(jsonPath(newYorkEntries, contains(
                        attractionTiming(4, "Gallery", "America/New_York", "2026-11-13T10:00-05:00", "2026-11-13T11:30-05:00"),
                        attractionTiming(5, "Lookout", "America/New_York", "2026-11-13T13:00-05:00", "2026-11-13T14:30-05:00"))))
                .andExpect(jsonPath("$.days[4].entries[0].timing.start").value("2026-11-14T18:00-05:00"))
                .andExpect(jsonPath("$.days[4].entries[0].timing.end").value("2026-11-15T09:00+01:00"))
                .andExpect(jsonPath("$.days[4].entries[0].transport.destinationZone").value("Europe/Belgrade"));
    }

    private static Map<String, Object> attractionTiming(int id, String name, String zone, String start, String end) {
        return Map.of("attractionId", id, "name", name, "timing", Map.of("zone", zone, "start", start, "end", end));
    }

    @Test
    void correctingAnArrivalZoneKeepsTheJourneyLengthAndFollowingLocalClock() throws Exception {
        var departureDate = LocalDate.parse("2026-11-10");
        var attractionDate = departureDate.plusDays(2);
        seedTrip(departureDate, attractionDate);
        long journey = addJourney(departureDate, "21:00", "Europe/Belgrade", "Europe/Lisbon", 180);
        long market = schedule(1, attractionDate, "10:00");
        lock(market);
        checkItinerary();
        var path = ITINERARY + "/entries/" + journey + "/transport";
        var request = new TransportItemFields(
                new TransportRouteDTO(TransportMode.FLIGHT, "A", "B", "Europe/Belgrade"),
                BigDecimal.valueOf(180), false, null);

        var review = requiresZoneReview(mockMvc.perform(put(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request))))
                .andExpect(jsonPath("$.zonePreview.entries[0].before.end").value("2026-11-10T23:00Z"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.end").value("2026-11-11T00:00+01:00"))
                .andExpect(jsonPath("$.zonePreview.entries[1].entryId").value(market))
                .andExpect(jsonPath("$.zonePreview.entries[1].before.start").value("2026-11-12T10:00Z"))
                .andExpect(jsonPath("$.zonePreview.entries[1].after.start").value("2026-11-12T10:00+01:00"));
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.zone").value("Europe/Lisbon"));

        mockMvc.perform(put(path).header("x-api-version", "1")
                        .header("x-itinerary-zone-review", zoneApproval(review))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2026-11-10T21:00+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2026-11-11T00:00+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.destinationZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2026-11-12T10:00+01:00"))
                .andExpect(jsonPath("$.days[2].entries[0].timing.end").value("2026-11-12T11:30+01:00"))
                .andExpect(jsonPath("$.days[2].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void aDateLineFlightStaysOnItsDepartureDateAndOffersOnlyFeasibleClockPositions() throws Exception {
        var november10 = LocalDate.parse("2026-11-10");
        var november11 = november10.plusDays(1);
        seedTrip(november10, november11);
        var flight = new TransportItemFields(new TransportRouteDTO(TransportMode.FLIGHT, "Tokyo", "Los Angeles",
                "America/Los_Angeles"), null, false, null, new UpdateItineraryEntryEndRequest(november10, "17:30"));
        var request = new AddItineraryItemRequest(november11, null, "00:30", "Asia/Tokyo", ItineraryItemKind.TRANSPORT,
                null, null, flight);
        var approval = zoneApproval(requiresZoneReview(addItem(request)));
        mockMvc.perform(post(ITINERARY + "/items").header("x-api-version", "1")
                        .header("x-itinerary-zone-review", approval)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        var savedFlight = saved().andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2026-11-11T00:30+09:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2026-11-10T17:30-08:00"))
                .andReturn().getResponse().getContentAsString();
        String departure = JsonPath.read(savedFlight, "$.days[1].entries[0].timing.start");
        String arrival = JsonPath.read(savedFlight, "$.days[1].entries[0].timing.end");
        assertThat(java.time.Duration.between(java.time.OffsetDateTime.parse(departure),
                java.time.OffsetDateTime.parse(arrival)).toMinutes()).isEqualTo(600);
        mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", november11.toString()).param("toDate", november11.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blockers[0].date").value(november10.toString()))
                .andExpect(jsonPath("$.blockers[0].kind").value("OVERNIGHT_ENTRY"))
                .andExpect(jsonPath("$.blockers[0].content").value("Tokyo \u2192 Los Angeles"));

        var attraction = new ScheduleAttractionRequest(1L, november10, "19:00", null, null);
        requiresZoneStartChoice(postSchedule(attraction))
                .andExpect(jsonPath("$.zoneStartChoices.options[*].zone", contains("Asia/Tokyo", "America/Los_Angeles")));
        saved().andExpect(content().json(savedFlight, JsonCompareMode.STRICT));
        postSchedule(new ScheduleAttractionRequest(1L, november10, "19:00", null, null, "-08:00"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2026-11-10T19:00-08:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.zone").value("America/Los_Angeles"))
                .andExpect(jsonPath("$.days[1].entries[0].transport.mode").value("FLIGHT"));
    }

    @Test
    void aJourneyCannotArriveBeforeTheFirstTripDate() throws Exception {
        var november11 = LocalDate.parse("2026-11-11");
        seedTrip(november11, november11);
        var route = new TransportRouteDTO(TransportMode.FLIGHT, "Tokyo", "Los Angeles", "America/Los_Angeles");
        addItem(new AddItineraryItemRequest(november11, null, "00:30", "Asia/Tokyo", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, BigDecimal.valueOf(600), false, null)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Tokyo \u2192 Los Angeles would arrive before the first trip date, 2026-11-11."));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty());
    }

    @Test
    void aLocalClockWithOnlyOneFeasiblePositionInheritsTheArrivalZoneWithoutAChoice() throws Exception {
        var november10 = LocalDate.parse("2026-11-10");
        seedTrip(november10, november10.plusDays(1));
        addJourney(november10, "00:30", "Europe/Belgrade", "America/Los_Angeles", 1560);
        postSchedule(new ScheduleAttractionRequest(1L, november10, "19:00", null, null))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].timing.zone").value("America/Los_Angeles"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2026-11-10T19:00-08:00"));
    }

    @Test
    void anOvernightArrivalOccupiesTheNextDayAndRemovingItRequiresReview() throws Exception {
        var departureDate = LocalDate.parse("2026-11-10");
        var next = departureDate.plusDays(1);
        seedTrip(departureDate, next);
        long journey = addJourney(departureDate, "23:00", "Europe/Belgrade", "Europe/Lisbon", 180);
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2026-11-11T01:00Z"));
        postSchedule(new ScheduleAttractionRequest(1L, next, "00:45", null, null)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The chosen time overlaps another itinerary entry. Choose another start or day."));
        long market = schedule(1, next, "02:00");
        var before = saved().andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2026-11-11T02:00Z"))
                .andReturn().getResponse().getContentAsString();
        var review = requiresZoneReview(remove(journey))
                .andExpect(jsonPath("$.zonePreview.entries[0].entryId").value(market))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.zone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value("2026-11-11T02:00+01:00"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(delete(ITINERARY + "/entries/{entryId}", journey).header("x-api-version", "1")
                        .header("x-itinerary-zone-review", zoneApproval(review)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].timing.zone").value("Europe/Belgrade"));
    }

    @ParameterizedTest
    @EnumSource(value = TransferMode.class, names = {"BUS", "TRAIN", "CAR", "BOAT", "FLIGHT"})
    void eligibleTransfersCanChangeZonesAndOnlyPushStartsThatCannotFit(TransferMode mode) throws Exception {
        var date = LocalDate.parse("2026-11-10");
        seedTrip(date, date);
        long market = schedule(1, date, "08:00");
        long garden = schedule(2, date, "10:00");
        schedule(3, date, "13:00");
        var steps = List.of(
                new ItineraryTransferStepDTO(mode, BigDecimal.valueOf(8), null),
                new ItineraryTransferStepDTO(TransferMode.WALKING, BigDecimal.valueOf(2), null));
        var request = new UpdateItineraryTransferRequest(steps, "Meet at the station", "Europe/Athens");
        var preview = requiresZoneReview(putTransfer(market, garden, request))
                .andExpect(jsonPath("$.zonePreview.entries[0].afterTransfer.end").value("2026-11-10T10:40+02:00"))
                .andExpect(jsonPath("$.zonePreview.entries[0].afterTransfer.minutes").value(10))
                .andExpect(jsonPath("$.zonePreview.entries[1].after.start").value("2026-11-10T10:40+02:00"))
                .andExpect(jsonPath("$.zonePreview.entries[2].after.start").value("2026-11-10T13:00+02:00"));
        mockMvc.perform(put(ITINERARY + "/transfers/{fromEntryId}/{toEntryId}", market, garden)
                        .header("x-api-version", "1").header("x-itinerary-zone-review", zoneApproval(preview))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.destinationZone").value("Europe/Athens"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.zone").value("Europe/Athens"));
        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                steps, "Use platform 6", "Europe/Athens")).andExpect(status().isNoContent());
        entityManager.flush();
        entityManager.createNativeQuery("SET CONSTRAINTS ALL IMMEDIATE").executeUpdate();
        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.note").value("Use platform 6"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2026-11-10T10:40+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2026-11-10T13:00+02:00"));
    }

    @ParameterizedTest
    @CsvSource({"WALKING, 1", "METRO, 1", "TRAM, 1", "BUS, 0"})
    void anIneligibleOrZeroTransferCannotChooseADestinationZone(TransferMode mode, int minutes) throws Exception {
        seedTrip();
        long market = schedule(1, TODAY, "08:00");
        long garden = schedule(2, TODAY, "10:00");
        putTransfer(market, garden, new UpdateItineraryTransferRequest(mode, BigDecimal.valueOf(minutes), null, "Europe/Lisbon"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "{destinationZoneAllowed = only positive bus, train, car, boat or flight journeys can choose a destination time zone}"));
        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist());
    }

    @Test
    void aZoneChangingTransferCannotPushAFixedStart() throws Exception {
        var date = LocalDate.parse("2026-11-10");
        seedTrip(date, date);
        long market = schedule(1, date, "08:00");
        long garden = schedule(2, date, "10:00");
        lock(garden);
        var before = saved().andReturn().getResponse().getContentAsString();
        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                TransferMode.TRAIN, BigDecimal.TEN, null, "Europe/Athens"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The 10-minute transfer from Market to Garden does not fit. Adjust the transfer or the entry times."))
                .andExpect(jsonPath("$.zonePreview.approval").doesNotExist())
                .andExpect(jsonPath("$.zonePreview.entries[1].after.zone").value("Europe/Athens"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aClockEditBeforeAJourneyKeepsItsRoutePositionAndPushesTheUnlockedJourney() throws Exception {
        var date = LocalDate.parse("2026-11-10");
        seedTrip(date, date);
        long market = schedule(1, date, "09:00");
        var route = new TransportRouteDTO(TransportMode.FLIGHT, "Belgrade", "Lisbon", "Europe/Lisbon");
        var addition = new AddItineraryItemRequest(date, market, null, null, ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, BigDecimal.valueOf(180), false, null));
        var preview = requiresZoneReview(addItem(addition));
        mockMvc.perform(post(ITINERARY + "/items").header("x-api-version", "1")
                        .header("x-itinerary-zone-review", zoneApproval(preview))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(addition)))
                .andExpect(status().isNoContent());

        putFact(ITINERARY + "/entries/" + market + "/start", new UpdateItineraryEntryStartRequest("15:00"));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2026-11-10T15:00+01:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2026-11-10T16:30+01:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2026-11-10T18:30Z"));
    }

    @Test
    void correctingTheInitialZoneOfAnEmptyCheckedItineraryDoesNotCreateAChangeNotice() throws Exception {
        seedTrip();
        checkItinerary();
        putFact(ITINERARY + "/time-zone", new UpdateItineraryTimeZoneRequest("Europe/Lisbon"));
        saved().andExpect(jsonPath("$.timeZone").value("Europe/Lisbon"))
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void correctingTheInitialZoneStopsAtASavedExplicitChoiceEvenWhenItPreviouslyMatched() throws Exception {
        var date = LocalDate.parse("2026-11-10");
        var after = date.plusDays(1);
        seedTrip(date, after);
        addJourney(date, "08:00", "Europe/Belgrade", "Europe/Belgrade", 60);
        schedule(1, after, "10:00");
        var path = ITINERARY + "/time-zone";
        var request = new UpdateItineraryTimeZoneRequest("Europe/Lisbon");
        var preview = requiresZoneReview(mockMvc.perform(put(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request))))
                .andExpect(jsonPath("$.zonePreview.previousInitialZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.zonePreview.initialZone").value("Europe/Lisbon"))
                .andExpect(jsonPath("$.zonePreview.entries.length()").value(1))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value("2026-11-10T08:00Z"))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.end").value("2026-11-10T10:00+01:00"));
        mockMvc.perform(put(path).header("x-api-version", "1")
                        .header("x-itinerary-zone-review", zoneApproval(preview))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.timeZone").value("Europe/Lisbon"))
                .andExpect(jsonPath("$.days[0].entries[0].transport.destinationZone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2026-11-11T10:00+01:00"))
                .andExpect(jsonPath("$.days[*].statistics.rideMinutes", contains(60, 0)))
                .andExpect(jsonPath("$.days[*].statistics.freeMinutes", contains(0, 0)));
    }

    @Test
    void aZoneCorrectionRequiresAnExplicitOccurrenceForANewlyRepeatedClock() throws Exception {
        var date = LocalDate.parse("2027-10-31");
        seedTrip(date, date);
        addItem(new AddItineraryItemRequest(date, null, "02:30", "UTC", ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect keys", BigDecimal.TEN, true, null), null))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        int entry = JsonPath.read(before, "$.days[0].entries[0].entryId");
        var path = ITINERARY + "/time-zone";
        var request = new UpdateItineraryTimeZoneRequest("Europe/Belgrade");
        requiresZoneStartChoice(mockMvc.perform(put(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request))))
                .andExpect(jsonPath("$.zoneStartChoices.entryId").value(entry))
                .andExpect(jsonPath("$.zoneStartChoices.options[*].offset", contains("+02:00", "+01:00")));
        var occurrence = ";" + entry + "=+01:00";
        var preview = requiresZoneReview(mockMvc.perform(put(path).header("x-api-version", "1")
                        .header("x-itinerary-zone-review", occurrence).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(request))))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value("2027-10-31T02:30+01:00"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        mockMvc.perform(put(path).header("x-api-version", "1").header("x-itinerary-zone-review", zoneApproval(preview) + occurrence)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-10-31T02:30+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-10-31T02:40+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true));
    }

    @Test
    void movingAJourneyChangesWhichEntriesInheritItsDestination() throws Exception {
        var date = LocalDate.parse("2026-11-10");
        var next = date.plusDays(1);
        var destination = date.plusDays(2);
        seedTrip(date, destination);
        long journey = addJourney(date, "09:00", "Europe/Belgrade", "Europe/Lisbon", 60);
        long market = schedule(1, next, "10:00");
        var move = new MoveItineraryEntryRequest(destination, null, null);
        var preview = requiresZoneReview(move(journey, move))
                .andExpect(jsonPath("$.zonePreview.entries[0].entryId").value(market))
                .andExpect(jsonPath("$.zonePreview.entries[0].after.start").value("2026-11-11T10:00+01:00"))
                .andExpect(jsonPath("$.zonePreview.entries[1].after.start").value("2026-11-12T09:00+01:00"));
        mockMvc.perform(put(ITINERARY + "/entries/{entryId}/position", journey).header("x-api-version", "1")
                        .header("x-itinerary-zone-review", zoneApproval(preview))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(move)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].timing.zone").value("Europe/Belgrade"))
                .andExpect(jsonPath("$.days[2].entries[0].transport.destinationZone").value("Europe/Lisbon"));
    }

    @Test
    void aMoveAfterAJourneyStillOffersBothOccurrencesOnAnEmptyDate() throws Exception {
        var departureDate = LocalDate.parse("2027-10-29");
        var date = departureDate.plusDays(2);
        seedTrip(departureDate, date);
        addJourney(departureDate, "09:00", "Europe/Lisbon", "Europe/Belgrade", 60);
        long market = schedule(1, departureDate.plusDays(1), "02:30");

        requiresZoneStartChoice(move(market, new MoveItineraryEntryRequest(date, null, null)))
                .andExpect(jsonPath("$.zoneStartChoices.options[*].offset", contains("+02:00", "+01:00")));
        saved().andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[2].entries").isEmpty());
        move(market, new MoveItineraryEntryRequest(date, null, "+01:00")).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[2].entries[0].timing.start").value("2027-10-31T02:30+01:00"));
    }

    private long addJourney(LocalDate date, String clock, String initialZone, String destination, int minutes) throws Exception {
        var route = new TransportRouteDTO(TransportMode.FLIGHT, "A", "B", destination);
        var result = addJourneyAndReload(date, clock, initialZone, route, minutes);
        return mapper.readValue(result.andReturn().getResponse().getContentAsString(), GetItineraryResponse.class)
                .days().stream().filter(day -> day.date().equals(date)).findFirst().orElseThrow().entries().getFirst().entryId();
    }

    private ResultActions addJourneyAndReload(LocalDate date, String clock, String initialZone, TransportRouteDTO route,
                                              int minutes) throws Exception {
        var request = new AddItineraryItemRequest(date, null, clock, initialZone, ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, BigDecimal.valueOf(minutes), false, null));
        var approval = zoneApproval(requiresZoneReview(addItem(request)));
        mockMvc.perform(post(ITINERARY + "/items").header("x-api-version", "1")
                        .header("x-itinerary-zone-review", approval)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
        return saved();
    }

    private static String zoneApproval(ResultActions preview) throws Exception {
        return JsonPath.read(preview.andReturn().getResponse().getContentAsString(), "$.zonePreview.approval");
    }

    private static ResultActions requiresZoneReview(ResultActions result) throws Exception {
        return zoneConflict(result, "Review and confirm the resulting itinerary time zone and clock changes.");
    }

    private static ResultActions requiresZoneStartChoice(ResultActions result) throws Exception {
        return zoneConflict(result, "The local time can occur in two places on the itinerary. Choose which start to use.");
    }

    private static ResultActions zoneConflict(ResultActions result, String message) throws Exception {
        return result.andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value(message));
    }

    @Test
    void aTransportArrivalSetsElapsedLengthAcrossADaylightSavingChange() throws Exception {
        var date = LocalDate.parse("2027-03-28");
        seedTrip(date, TODAY);
        var route = new TransportRouteDTO(TransportMode.BUS, "Old Town", "Airport");
        var arrival = new UpdateItineraryEntryEndRequest(date, "03:15");

        addItem(new AddItineraryItemRequest(date, null, "01:45", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, null, false, null, arrival)))
                .andExpect(status().isNoContent());
        var persisted = saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-28T01:45+01:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-28T03:15+02:00"))
                .andReturn().getResponse().getContentAsString();
        var entryUrl = ITINERARY + "/entries/" + JsonPath.read(persisted, "$.days[0].entries[0].entryId");

        putFact(entryUrl + "/start", new UpdateItineraryEntryStartRequest("03:00"));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-28T03:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(false));

        putFact(entryUrl + "/transport", new TransportItemFields(route, null, false, null,
                new UpdateItineraryEntryEndRequest(date, "04:15")));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-28T03:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-28T04:15+02:00"));

        putFact(entryUrl + "/planned-length", new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.ONE));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-28T03:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-28T03:01+02:00"));
    }

    @Test
    void aTransportDepartingAfterAnEntryKeepsTheResolvedSecondOccurrence() throws Exception {
        var date = LocalDate.parse("2027-10-31");
        seedTrip(date, date);
        addItem(new AddItineraryItemRequest(date, null, "01:30", "Europe/Belgrade", ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect keys", BigDecimal.valueOf(120), false, null), null))
                .andExpect(status().isNoContent());
        var persisted = saved().andReturn().getResponse().getContentAsString();
        long anchor = mapper.readValue(persisted, GetItineraryResponse.class).days().getFirst().entries().getFirst().entryId();

        addItem(new AddItineraryItemRequest(date, anchor, null, null, ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(new TransportRouteDTO(TransportMode.CAR, "Station", "Hotel"),
                null, false, null, new UpdateItineraryEntryEndRequest(date, "03:00"))))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-10-31T02:30+01:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.repeatedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-10-31T03:00+01:00"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false));
    }

    @ParameterizedTest
    @EnumSource(TransportMode.class)
    void everyTransportModeCanBeSavedWithAOneMinuteLength(TransportMode mode) throws Exception {
        seedTrip();
        addItem(new AddItineraryItemRequest(TODAY, null, "10:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(new TransportRouteDTO(mode, "A", "B"),
                BigDecimal.ONE, false, null))).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].transport.mode").value(mode.name()))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:01+02:00"));
    }

    @Test
    void transportRouteChangesInvalidateTheCheckAndMovingTheUnlockedItemRecalculatesArrival() throws Exception {
        var third = TOMORROW.plusDays(1);
        seedTrip(TODAY, third);
        var original = new TransportRouteDTO(TransportMode.BUS, "Old Town", "Airport");
        var revised = new TransportRouteDTO(TransportMode.TRAIN, "Central", "Terminal");
        addItem(new AddItineraryItemRequest(TODAY, null, "23:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(original, BigDecimal.valueOf(180), false, "Line 10")))
                .andExpect(status().isNoContent());
        var persisted = saved().andReturn().getResponse().getContentAsString();
        var entryId = mapper.readValue(persisted, GetItineraryResponse.class).days().getFirst().entries().getFirst().entryId();
        var entryUrl = ITINERARY + "/entries/" + entryId;
        checkItinerary();

        putFact(entryUrl + "/transport", new TransportItemFields(revised, BigDecimal.valueOf(180), false, "Carriage 4"));
        saved().andExpect(jsonPath("$.changeNotices[0].reasons", contains("TYPED_ITEM_CHANGED")))
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Central \u2192 Terminal"))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
        var beforeSecondEdit = readCheckRequest();

        var tram = new TransportRouteDTO(TransportMode.TRAM, "Central", "Terminal");
        putFact(entryUrl + "/transport", new TransportItemFields(tram, BigDecimal.valueOf(180), false, "Carriage 4"));
        submitCheck(beforeSecondEdit).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));

        lock(entryId);
        putFact(entryUrl + "/fixed-start", new UpdateItineraryEntryFixedStartRequest(false));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T23:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-30T02:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(false));
        move(entryId, TOMORROW, null).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(entryId))
                .andExpect(jsonPath("$.days[1].entries[0].transport.mode").value("TRAM"))
                .andExpect(jsonPath("$.days[1].entries[0].note").value("Carriage 4"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T23:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-31T02:00+02:00"))
                .andExpect(jsonPath("$.days[2].entries").isEmpty());
        checkItinerary();

        remove(entryId).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Central \u2192 Terminal"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "1.5"})
    void transportRejectsANonPositiveOrFractionalLength(String minutes) throws Exception {
        seedTrip();
        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(new TransportRouteDTO(TransportMode.TRAIN, "Central", "Terminal"),
                new BigDecimal(minutes), false, null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("{transport.wholeMinutes = enter positive whole planned minutes}"));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', nullValues = "missing", value = {
            "missing|Central|Terminal|{transport.route.mode = must not be null}",
            "TRAIN|' '|Terminal|{transport.route.origin = must not be blank}",
            "TRAIN|Central|' '|{transport.route.destination = must not be blank}"
    })
    void transportRequiresAModeAndBothRouteNames(TransportMode mode, String origin, String destination, String error)
            throws Exception {
        seedTrip();
        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(new TransportRouteDTO(mode, origin, destination),
                BigDecimal.ONE, false, null))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(error));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty());
    }

    @Test
    void transportRejectsContradictoryOrZeroLengthArrivalInput() throws Exception {
        seedTrip();
        var route = new TransportRouteDTO(TransportMode.BOAT, "Port", "Island");
        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, BigDecimal.ONE, false, null,
                new UpdateItineraryEntryEndRequest(TODAY, "09:10"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "{transport.singleTimingInput = enter either planned minutes or an arrival date and time}"));
        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, null, false, null,
                new UpdateItineraryEntryEndRequest(TODAY, "09:00"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("The planned length for Port \u2192 Island must be at least one minute."));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty());
    }

    @Test
    void anInitialMealNeedsBothAStartAndAnItineraryZone() throws Exception {
        seedTrip();
        var before = saved().andReturn().getResponse().getContentAsString();

        addItem(new AddItineraryItemRequest(TODAY, null, null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Lunch", BigDecimal.valueOf(60), false, null), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Enter the required timing details to add this item."))
                .andExpect(jsonPath("$.schedulingInputs.requiredInputs", contains("START", "TIME_ZONE")));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void anEmptyDayProposalDoesNotChooseANewPositionIfAnEntryAppears() throws Exception {
        seedTrip();
        schedule(1, TODAY, "09:00");
        var before = saved().andReturn().getResponse().getContentAsString();

        addItem(new AddItineraryItemRequest(TODAY, null, "12:30", null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Lunch", BigDecimal.valueOf(60), false, null), null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The insertion position changed. Refresh the itinerary and choose where to add the item again."));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @ParameterizedTest(name = "The {0} fixed start leaves {1} minutes for breakfast")
    @CsvSource({"09:40, 10", "09:30, 0"})
    void aMealThatDoesNotFitReportsTheLongestShorterLengthWithoutChangingTheDay(
            String fixedStart, int maximumPlannedMinutes) throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 30));
        var market = schedule(1, TODAY, "09:00");
        lock(schedule(2, TODAY, fixedStart));
        var before = saved().andReturn().getResponse().getContentAsString();

        addItem(new AddItineraryItemRequest(TODAY, market, null, null, ItineraryItemKind.MEAL,
                new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, null), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("That timing conflicts with the fixed start of Garden. Choose another clock or length."))
                .andExpect(jsonPath("$.maximumPlannedMinutes").value(maximumPlannedMinutes));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void mealDetailsStayWithTheEntryThroughAnEditAMoveAndRemoval() throws Exception {
        seedTrip();
        addItem(new AddItineraryItemRequest(TODAY, null, "13:00", "Europe/Belgrade", ItineraryItemKind.MEAL,
                new ItineraryItemFields("Lunch", BigDecimal.valueOf(40), false, "Find a table outside."), null))
                .andExpect(status().isNoContent());
        var response = saved().andReturn().getResponse().getContentAsString();
        var lunch = mapper.readValue(response, GetItineraryResponse.class).days().getFirst().entries().getFirst().entryId();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        join(lunch, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        var beforeEdit = readCheckRequest();

        putFact(ITINERARY + "/entries/" + lunch + "/item",
                new ItineraryItemFields("Picnic", BigDecimal.valueOf(40), false, "Take the red blanket."));

        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("TYPED_ITEM_CHANGED")));
        submitCheck(beforeEdit).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());

        lock(lunch);
        move(lunch, TOMORROW, null).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(lunch))
                .andExpect(jsonPath("$.days[1].entries[0].kind").value("MEAL"))
                .andExpect(jsonPath("$.days[1].entries[0].name").value("Picnic"))
                .andExpect(jsonPath("$.days[1].entries[0].note").value("Take the red blanket."))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[*].attractionId", contains(2)))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T13:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T13:40+02:00"))
                .andExpect(jsonPath("$.days[*].statistics.mealMinutes", contains(0, 40)))
                .andExpect(jsonPath("$.days[1].statistics.meals[0].name").value("Picnic"));
        checkItinerary();

        remove(lunch).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("The saved itinerary changed. Refresh it and review the group change again."));
        mockMvc.perform(delete(ITINERARY + "/entries/{id}", lunch).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RemoveItineraryEntryRequest(null, List.of(2L)))))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[?(@.attractionId == 2)].attractionId", contains(2)))
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Picnic"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED")))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
    }

    @Test
    void mealInsertionConfirmsTheBrokenTransferAndPushesOnlyTheOverlappingStart() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        var market = schedule(1, TODAY, "09:00");
        var garden = schedule(2, TODAY, "09:40");
        var park = schedule(3, TODAY, "10:30");
        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        putTransfer(garden, park, walking(5)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        var brokenTransfer = mapper.readValue(before, GetItineraryResponse.class)
                .days().getFirst().entries().getFirst().outgoingTransfer();
        var breakfast = new ItineraryItemFields("Breakfast", BigDecimal.valueOf(25), false, null);

        addItem(new AddItineraryItemRequest(TODAY, market, null, null, ItineraryItemKind.MEAL, breakfast, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[*].transfer.toEntryId", contains(Math.toIntExact(garden))));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        addItem(new AddItineraryItemRequest(TODAY, market, null, null, ItineraryItemKind.MEAL, breakfast, List.of(brokenTransfer)))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Breakfast", "Garden", "Park")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start", contains(
                        "2027-03-29T09:00+02:00", "2027-03-29T09:30+02:00",
                        "2027-03-29T09:55+02:00", "2027-03-29T10:30+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[2].outgoingTransfer.steps[0].minutes").value(5));
    }

    @ParameterizedTest(name = "{0}, {1} minutes")
    @CsvSource(delimiter = '|', nullValues = "missing", value = {
            "Collect keys|missing|{item.plannedMinutes = must not be null}",
            "Collect keys|0|{item.wholeMinutes = enter positive whole planned minutes}",
            "Collect keys|1.5|{item.wholeMinutes = enter positive whole planned minutes}",
            "' '|1|{item.name = must not be blank}"
    })
    void otherItemsRequireANameAndAPositiveWholeLength(String name, BigDecimal minutes, String message) throws Exception {
        seedTrip();
        var before = saved().andReturn().getResponse().getContentAsString();

        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.OTHER,
                new ItineraryItemFields(name, minutes, false, null), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aDishWithoutAVisitDurationCanJoinAManuallyScheduledRestaurantWithoutTakingTime() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        putFact("/trips/1/attractions/2/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        addItem(new AddItineraryItemRequest(TODAY, null, "13:00", "Europe/Belgrade", ItineraryItemKind.MEAL,
                new ItineraryItemFields("Trattoria Roma", BigDecimal.valueOf(40), false, null), null))
                .andExpect(status().isNoContent());
        Number lunch = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[0].entryId");
        checkItinerary();

        join(lunch.longValue(), new JoinItineraryAttractionRequest(2L, null, null, null))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Trattoria Roma")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T13:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T13:40+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].attractionId").value(2))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].category").value("FOOD"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", containsInAnyOrder(1, 3, 4, 5)))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("GROUP_CHANGED")));
    }

    @ParameterizedTest(name = "{1} shares the time of a scheduled {0}")
    @CsvSource({"EATERY, FOOD", "EATERY, DRINK", "BEVERAGE_SPOT, FOOD", "BEVERAGE_SPOT, DRINK"})
    void foodOrDrinkCanJoinAVenueWithoutAVisitDuration(AttractionCategoryDTO venue, AttractionCategoryDTO member)
            throws Exception {
        seedTrip();
        putFact("/attractions/1/category", new UpdateAttractionCategoryRequest(venue));
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(40, 40));
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(member));
        putFact("/trips/1/attractions/2/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        var host = schedule(1, TODAY, "13:00");
        checkItinerary();

        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].attractionId", contains(1)))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T13:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T13:40+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(2)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", containsInAnyOrder(3, 4, 5)))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("GROUP_CHANGED")));
    }

    @Test
    void aStandaloneDrinkGivesUpItsTimeAndTransfersButKeepsItsCheckedSourceWhenJoiningAMeal() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.DRINK));
        var meal = addMealOnEmptyDay(TODAY, "09:00", "Cafe Europa", 30);
        var drink = schedule(2, TODAY, "10:00");
        var following = schedule(3, TODAY, "12:00");
        putTransfer(meal, drink, walking(10)).andExpect(status().isNoContent());
        putTransfer(drink, following, walking(5)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/attractions/2/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));
        var before = saved().andReturn().getResponse().getContentAsString();
        var entries = mapper.readValue(before, GetItineraryResponse.class).days().getFirst().entries();
        var transfers = List.of(entries.getFirst().outgoingTransfer(), entries.get(1).outgoingTransfer());

        join(meal, new JoinItineraryAttractionRequest(2L, drink, null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[*].transfer.steps[0].minutes", contains(10, 5)));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        join(meal, new JoinItineraryAttractionRequest(2L, drink, null, transfers)).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].entryId", contains(Math.toIntExact(meal), following.intValue())))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings", contains("PERMANENTLY_CLOSED")))
                .andExpect(jsonPath("$.days[0].statistics.mealMinutes").value(30))
                .andExpect(jsonPath("$.days[0].statistics.attractionTypes[?(@.category == 'DRINK')].count", contains(1)))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceBaseline").value("AT_LAST_CHECK"));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void mealMembersCanBeReorderedMovedBetweenMealsAndReturnedToUnscheduledWithoutRetimingEitherMeal() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        putFact("/attractions/3/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.DRINK));
        putFact("/attractions/4/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        var lunch = addMealOnEmptyDay(TODAY, "12:00", "Bistro", 40);
        var dinner = addMealOnEmptyDay(TOMORROW, "19:00", "Trattoria", 60);
        join(lunch, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(lunch, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        join(dinner, new JoinItineraryAttractionRequest(4L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();

        putFact(ITINERARY + "/entries/" + lunch + "/grouped-attractions/order",
                new ReorderGroupedAttractionsRequest(List.of(3L, 2L)));
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(3, 2)));
        regroup(lunch, 3, dinner).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(2)))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[*].attractionId", contains(4, 3)))
                .andExpect(jsonPath("$.days[*].entries[*].timing.end", contains("2027-03-29T12:40+02:00", "2027-03-30T20:00+02:00")))
                .andExpect(jsonPath("$.changeNotices[*].reasons[*]", contains("GROUP_CHANGED", "GROUP_CHANGED")));

        mockMvc.perform(delete(ITINERARY + "/entries/{meal}/grouped-attractions/2", lunch).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T12:40+02:00"))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(1, 2, 5)));
    }

    @Test
    void aDrinkKeepsSharedTimeWhenMovedBetweenAVenueAndAMeal() throws Exception {
        seedTrip();
        putFact("/attractions/1/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.EATERY));
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(40, 40));
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.DRINK));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(10, 10));
        var cafe = schedule(1, TODAY, "10:00");
        var drink = schedule(2, TODAY, "11:00");
        var meal = addMealOnEmptyDay(TOMORROW, "12:00", "Lunch", 30);
        join(cafe, new JoinItineraryAttractionRequest(2L, drink, null, null)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].attractionId", contains(1)))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:40+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings").isEmpty());

        regroup(cafe, 2, meal).andExpect(status().isNoContent());
        regroup(meal, 2, cafe).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(2)))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions").doesNotExist());

        mockMvc.perform(delete(ITINERARY + "/entries/{host}/grouped-attractions/2", cafe).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[*].entries[*].timing.end", contains("2027-03-29T10:40+02:00", "2027-03-30T12:30+02:00")))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", containsInAnyOrder(2, 3, 4, 5)));
    }

    @Test
    void givingADishOnAVenueItsOwnTimeRequiresReturningItToUnscheduled() throws Exception {
        seedTrip();
        putFact("/attractions/1/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.BEVERAGE_SPOT));
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(10, 10));
        var venue = schedule(1, TODAY, "12:00");
        var park = schedule(3, TOMORROW, "10:00");
        badGroupRequest(join(venue, new JoinItineraryAttractionRequest(2L, null, new VisitDurationDTO(10, 10), null)),
                "Dishes and drinks share the venue's time. Do not enter a separate duration.");
        join(venue, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        badGroupRequest(setContribution(venue, 2, BigDecimal.TEN),
                "Dishes and drinks share the venue's time. Do not enter a separate duration.");
        badGroupRequest(extract(venue, 2, new ExtractGroupedAttractionRequest(TOMORROW, park, null, null)),
                "Return the attraction to Unscheduled before changing between shared and separate timing.");
        badGroupRequest(regroup(venue, 2, park),
                "Return the attraction to Unscheduled before changing between shared and separate timing.");
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void reclassifyingAHostAsAnEateryDoesNotTurnAnExistingTimedVisitIntoAMealMember() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(5, 15));
        var host = schedule(1, TODAY, "10:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        putFact("/attractions/1/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.EATERY));
        var meal = addMealOnEmptyDay(TOMORROW, "12:00", "Lunch", 30);

        badGroupRequest(regroup(host, 2, meal),
                "Return the attraction to Unscheduled before changing between a meal and a timed attraction.");
        setContribution(host, 2, BigDecimal.TEN).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(10))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions").doesNotExist());
    }

    @Test
    void givingAMealMemberItsOwnTimeRequiresReturningItToUnscheduled() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        putFact("/trips/1/attractions/2/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        var meal = addMealOnEmptyDay(TODAY, "12:00", "Bistro", 40);
        var attractionHost = schedule(1, TOMORROW, "10:00");
        badGroupRequest(join(meal, new JoinItineraryAttractionRequest(2L, null, new VisitDurationDTO(15, 15), null)),
                "Dishes and drinks share the meal's time. Do not enter a separate duration.");
        join(meal, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        badGroupRequest(setContribution(meal, 2, BigDecimal.TEN),
                "Dishes and drinks share the meal's time. Do not enter a separate duration.");
        badGroupRequest(extract(meal, 2, new ExtractGroupedAttractionRequest(TOMORROW, attractionHost, null, null)),
                "Return the attraction to Unscheduled before changing between a meal and a timed attraction.");
        badGroupRequest(regroup(meal, 2, attractionHost),
                "Return the attraction to Unscheduled before changing between a meal and a timed attraction.");
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(delete(ITINERARY + "/entries/{meal}/grouped-attractions/2", meal).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        postSchedule(new ScheduleAttractionRequest(2L, TOMORROW, "15:00", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Enter the required details to add this attraction."))
                .andExpect(jsonPath("$.schedulingInputs.requiredInputs", contains("VISIT_DURATION")));
        postSchedule(new ScheduleAttractionRequest(2L, TOMORROW, "15:00", null, new VisitDurationDTO(15, 15)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries[1].attractionId").value(2))
                .andExpect(jsonPath("$.days[1].entries[1].timing.end").value("2027-03-30T15:15+02:00"));
    }

    @Test
    void regroupingCannotBypassHostAndMealCategoryRestrictions() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.DRINK));
        var meal = addMealOnEmptyDay(TODAY, "12:00", "Bistro", 40);
        addItem(new AddItineraryItemRequest(TODAY, meal, null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("Collect tickets", BigDecimal.TEN, false, null), null)).andExpect(status().isNoContent());
        Number other = JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.days[0].entries[1].entryId");
        var host = schedule(1, TOMORROW, "10:00");
        badGroupRequest(join(other.longValue(), new JoinItineraryAttractionRequest(2L, null, null, null)),
                "Only attraction entries and meals can host grouped attractions.");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        badGroupRequest(regroup(host, 2, other.longValue()), "Only attraction entries and meals can host grouped attractions.");
        badGroupRequest(regroup(host, 3, meal), "Only Food and Drink attractions can be added to a meal.");
        badGroupRequest(regroup(host, 2, meal),
                "Return the attraction to Unscheduled before changing between a meal and a timed attraction.");
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aMealMemberCanChangeBetweenFoodAndDrinkButMustLeaveTheMealBeforeBecomingAVenue() throws Exception {
        seedTrip();
        var categoryPath = "/attractions/2/category";
        putFact(categoryPath, new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        var meal = addMealOnEmptyDay(TODAY, "12:00", "Bistro", 40);
        join(meal, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        putFact(categoryPath, new UpdateAttractionCategoryRequest(AttractionCategoryDTO.DRINK));
        var before = saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].category").value("DRINK"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].field").value("CATEGORY"))
                .andReturn().getResponse().getContentAsString();

        var venue = new UpdateAttractionCategoryRequest(AttractionCategoryDTO.EATERY);
        mockMvc.perform(put(categoryPath).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(venue)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Remove this attraction from its itinerary meals before changing it to a category other than Food or Drink."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(delete(ITINERARY + "/entries/{meal}/grouped-attractions/2", meal).header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        putFact(categoryPath, venue);
        saved().andExpect(jsonPath("$.unscheduledAttractions[?(@.attractionId == 2)].category", contains("EATERY")));
    }

    private static void badGroupRequest(ResultActions result, String message) throws Exception {
        result.andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));
    }

    @ParameterizedTest
    @EnumSource(value = AttractionCategoryDTO.class, names = {"PARK", "EATERY", "BEVERAGE_SPOT"})
    void aMealBlocksOverlapsAndCannotGroupAVenueOrServeAsASourceEntry(AttractionCategoryDTO category) throws Exception {
        seedTrip();
        putFact("/attractions/3/category", new UpdateAttractionCategoryRequest(category));
        addItem(new AddItineraryItemRequest(TODAY, null, "09:00", "Europe/Belgrade", ItineraryItemKind.MEAL,
                new ItineraryItemFields("Breakfast", BigDecimal.valueOf(30), false, null), null))
                .andExpect(status().isNoContent());
        var market = schedule(1, TODAY, "10:00");
        var before = saved().andReturn().getResponse().getContentAsString();
        var meal = mapper.readValue(before, GetItineraryResponse.class).days().getFirst().entries().getFirst().entryId();

        postSchedule(new ScheduleAttractionRequest(2L, TODAY, "09:10", null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("The chosen time overlaps another itinerary entry. Choose another start or day."));
        join(meal, new JoinItineraryAttractionRequest(3L, null, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Only Food and Drink attractions can be added to a meal."));
        join(market, new JoinItineraryAttractionRequest(3L, meal, null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("The saved entry changed. Refresh the itinerary and review the move again."));
        mockMvc.perform(put(ITINERARY + "/entries/{item}/planned-length", meal).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(
                                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.ZERO))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("The planned length for Breakfast must be at least one minute."));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void joiningAnUnscheduledAttractionExtendsTheHostAndMovesOnlyTheOverlappingEntry() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 45));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(0, 5));
        var host = schedule(1L, TODAY, "09:00");
        schedule(2L, TODAY, "09:47");
        schedule(4L, TODAY, "15:00");
        lock(host);
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        badGroupRequest(join(host, new JoinItineraryAttractionRequest(3L, null, new VisitDurationDTO(0, 0), null)),
                "The trip already has a valid visit duration for this attraction. Edit it on the board to change it.");
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        join(host, new JoinItineraryAttractionRequest(3L, null, null, null))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        saved().andExpect(jsonPath("$.days[0].entries[*].timing.start", contains(
                        "2027-03-29T09:00+02:00", "2027-03-29T09:50+02:00", "2027-03-29T15:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:50+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].attractionId").value(3))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration",
                        equalTo(Map.of("minMinutes", 0, "maxMinutes", 5))))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(5))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(5)))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].entryId").value(host))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("PLANNED_LENGTH_CHANGED", "GROUP_CHANGED")));
    }

    @Test
    void shiftingAWholeDayKeepsItsLockedHostAndOrderedGroupTogether() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(10, 10));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the side entrance."));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        var impact = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", "2027-03-30").param("toDate", "2027-03-31"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String confirmation = JsonPath.read(impact, "$.confirmation");
        putFact("/trips/1/range", new UpdateTripRangeRequest(TOMORROW, LocalDate.parse("2027-03-31"),
                null, null, null, confirmation));

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(host))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-30T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-30T10:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(3, 2)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].contributionMinutes", contains(10, 5)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[1].tripNote").value("Use the side entrance."));
    }

    @Test
    void joiningAScheduledAttractionKeepsItsAllocationAndRequiresConfirmingTransferRemoval() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(90, 105));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the south entrance."));
        var host = schedule(1L, TODAY, "09:00");
        var standalone = schedule(2L, TODAY, "10:30");
        var next = schedule(3L, TODAY, "12:30");
        lock(standalone);
        lock(host);
        putFact(ITINERARY + "/entries/" + standalone + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(90)));
        putTransfer(host, standalone, walking(0)).andExpect(status().isNoContent());
        putTransfer(standalone, next, walking(10)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(60, 120));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the north entrance."));
        putFact("/attractions/2/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));
        var before = saved().andReturn().getResponse().getContentAsString();
        var original = mapper.readValue(before, GetItineraryResponse.class).days().getFirst().entries();
        var transfersToRemove = List.of(original.getFirst().outgoingTransfer(), original.get(1).outgoingTransfer());

        mockMvc.perform(post(ITINERARY + "/entries/{hostEntryId}/grouped-attractions", host)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("attractionId", 2L, "standaloneEntryId", standalone,
                                "transfersToRemoveWithSourceEntry", transfersToRemove))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The saved entry changed. Refresh the itinerary and review the move again."));
        mockMvc.perform(post(ITINERARY + "/entries/{hostEntryId}/grouped-attractions", host)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("attractionId", 2L, "sourceEntryId", standalone,
                                "transfersToRemove", transfersToRemove))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."));
        join(host, new JoinItineraryAttractionRequest(2L, standalone, null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[*].transfer.steps[0].minutes", contains(0, 10)));
        join(host, new JoinItineraryAttractionRequest(2L, standalone, new VisitDurationDTO(5, 5), transfersToRemove))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("{durationCorrectionForUnscheduledAttraction = "
                        + "omit visitDuration when sourceEntryId is set}"));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        join(host, new JoinItineraryAttractionRequest(2L, standalone, null, transfersToRemove))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].entryId", contains(host.intValue(), next.intValue())))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T11:15+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.maxMinutes").value(120))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(90))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].tripNote").value("Use the north entrance."))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].fixedStart").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings", contains("PERMANENTLY_CLOSED")))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[?(@.field == 'TRIP_NOTE')].baseline",
                        contains("Use the south entrance.")))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[?(@.field == 'VISIT_DURATION')].baselineVisitDuration",
                        contains(Map.of("minMinutes", 90, "maxMinutes", 105))));
    }

    @Test
    void changingTheGroupTotalChangesOnlyTheHostAllocationAndMovingKeepsMemberOrder() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 45));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(0, 0));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.changeNotices[0].reasons", contains("GROUP_CHANGED")));

        putFact(ITINERARY + "/entries/" + host + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(35)));
        mockMvc.perform(put(ITINERARY + "/entries/{id}/planned-length", host).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(34)))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The group's planned length for Market must be between 35 and 50 minutes."));

        move(host, TOMORROW, null).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T09:35+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[*].attractionId", contains(3, 2)))
                .andExpect(jsonPath("$.days[1].entries[0].groupedAttractions[*].contributionMinutes", contains(5, 0)));
    }

    @Test
    void reorderingChangesTheCheckStateButNotTheHostIntervalAndSurvivesSourceEdits() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        var originalCheck = readCheckRequest();

        putFact(ITINERARY + "/entries/" + host + "/grouped-attractions/order",
                new ReorderGroupedAttractionsRequest(List.of(3L, 2L)));
        submitCheck(originalCheck).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:05+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("GROUP_CHANGED")));

        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(10, 10));
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(3, 2)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].contributionMinutes", contains(15, 5)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[1].warnings",
                        contains("PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].attractionId").value(2));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"));
    }

    @Test
    void regroupingTransfersTheSavedAllocationAndKeepsBothHostsInPlace() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/3/note", new UpdateTripAttractionNoteRequest("Use the west gate."));
        putFact("/trips/1/attractions/4/visit-time", visitDurationRequest(30, 30));
        var destination = schedule(2L, TODAY, "09:00");
        var following = schedule(4L, TODAY, "09:33");
        var source = schedule(1L, TODAY, "11:15");
        lock(destination);
        lock(following);
        join(source, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        var before = saved().andReturn().getResponse().getContentAsString();

        regroup(source, 3, destination)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "That timing conflicts with the fixed start of Gallery. Choose another clock or length."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        putFact(ITINERARY + "/entries/" + following + "/fixed-start", new UpdateItineraryEntryFixedStartRequest(false));
        regroup(source, 3, destination).andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));
        saved().andExpect(jsonPath("$.days[0].entries[*].timing.start",
                        contains("2027-03-29T09:00+02:00", "2027-03-29T09:35+02:00", "2027-03-29T11:15+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:35+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(5))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].tripNote").value("Use the west gate."))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings",
                        contains("PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")))
                .andExpect(jsonPath("$.days[0].entries[2].timing.end").value("2027-03-29T12:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].baselineVisitDuration",
                        equalTo(Map.of("minMinutes", 5, "maxMinutes", 5))));
    }

    @Test
    void regroupingCanPushTheUnlockedHostThatLosesTheMember() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(60, 60));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        var destination = schedule(1L, TODAY, "09:00");
        var source = schedule(2L, TODAY, "10:00");
        lock(destination);
        join(source, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());

        regroup(source, 3, destination).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:05+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(5))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T10:05+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T10:35+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false))
                .andExpect(jsonPath("$.days[0].entries[1].groupedAttractions").doesNotExist());
    }

    @Test
    void regroupingRejectsAZeroDestinationEntryId() throws Exception {
        regroup(10, 7, 0).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("{destinationEntryId = must be greater than 0}"));
    }

    @Test
    void extractingBeforeTheHostPushesOnlyItsUnlockedStartAndUsesItsShortenedLength() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(60, 60));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        schedule(1L, TODAY, "09:00");
        var host = schedule(2L, TODAY, "10:00");
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        var request = new ExtractGroupedAttractionRequest(TODAY, host, null, null);
        lock(host);
        var before = saved().andReturn().getResponse().getContentAsString();

        extract(host, 3, request).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The move conflicts with the fixed start of Garden. Choose another position or day."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        putFact(ITINERARY + "/entries/" + host + "/fixed-start", new UpdateItineraryEntryFixedStartRequest(false));
        extract(host, 3, request).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].attractionId", contains(1, 3, 2)))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T10:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T10:05+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].timing.start").value("2027-03-29T10:05+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].timing.end").value("2027-03-29T10:35+02:00"))
                .andExpect(jsonPath("$.days[0].entries[2].groupedAttractions").doesNotExist());
    }

    @Test
    void extractionIntoAGapUsesTheShortenedHostAndRequiresConfirmingTheDisconnectedTransfer() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/3/note", new UpdateTripAttractionNoteRequest("Use the west gate."));
        var host = schedule(1L, TODAY, "09:00");
        var next = schedule(2L, TODAY, "10:00");
        lock(host);
        lock(next);
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        putTransfer(host, next, walking(10)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/trips/1/attractions/3/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        putFact("/attractions/3/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));
        var before = saved().andReturn().getResponse().getContentAsString();

        extract(host, 3, new ExtractGroupedAttractionRequest(TODAY, next, null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.toEntryId").value(next));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var transfer = new ItineraryTransferDTO(host, next, TransferMode.WALKING, 10, null);
        extract(host, 3, new ExtractGroupedAttractionRequest(TODAY, next, null, List.of(transfer)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].attractionId", contains(1, 3, 2)))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:45+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T09:45+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T09:50+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false))
                .andExpect(jsonPath("$.days[0].entries[1].tripNote").value("Use the west gate."))
                .andExpect(jsonPath("$.days[0].entries[1].warnings",
                        contains("PERMANENTLY_CLOSED", "UNUSABLE_SOURCE_DURATION", "MISSING_TRANSFER")))
                .andExpect(jsonPath("$.changeNotices[1].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[1].sourceChanges[?(@.field == 'VISIT_DURATION')].baselineVisitDuration",
                        contains(Map.of("minMinutes", 5, "maxMinutes", 5))));
    }

    @Test
    void extractionToAnEmptyDayNeedsAClockWithoutCreatingALock() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(0, 0));
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        extract(host, 3, new ExtractGroupedAttractionRequest(TOMORROW, null, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Enter the required details to add this attraction."))
                .andExpect(jsonPath("$.schedulingInputs.requiredInputs", contains("START")));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        extract(host, 3, new ExtractGroupedAttractionRequest(TOMORROW, null, "14:30", null))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.days[1].entries[0].attractionId").value(3))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T14:30+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T14:30+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(false));
    }

    @Test
    void changingAGroupedContributionKeepsItsMemberOrderHostAllocationAndSources() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the side door."));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:05+02:00"));

        setContribution(host, 2, BigDecimal.valueOf(2))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        var result = saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(host))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:02+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.minMinutes").value(45))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.maxMinutes").value(45))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(2, 3)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].contributionMinutes", contains(2, 15)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.minMinutes").value(2))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.maxMinutes").value(5))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].tripNote").value("Use the side door."))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].entryId").value(host))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("PLANNED_LENGTH_CHANGED", "GROUP_CHANGED")))
                .andReturn().getResponse().getContentAsString();

        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        saved().andExpect(content().json(result, JsonCompareMode.STRICT));

        checkItinerary();
        var checked = saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty()).andReturn().getResponse().getContentAsString();
        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        saved().andExpect(content().json(checked, JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @MethodSource("invalidContributionReplacements")
    void aContributionReplacementMustUseTheMembersCurrentSource(UpdateTripAttractionVisitTimeRequest request,
                                                                 int minutes, String message)
            throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        putFact("/trips/1/attractions/2/visit-time", request);
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        var response = setContribution(host, 2, BigDecimal.valueOf(minutes)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message))
                .andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(response, ErrorResponse.class).visitDuration()).isEqualTo(request.visitDuration());

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    private static Stream<Arguments> invalidContributionReplacements() {
        var outsideRange = "The duration contribution for Garden must be within its current visit duration.";
        return Stream.of(
                Arguments.of(visitDurationRequest(2, 5), 0, outsideRange),
                Arguments.of(visitDurationRequest(2, 5), 1, outsideRange),
                Arguments.of(visitDurationRequest(2, 5), 6, outsideRange),
                Arguments.of(visitDurationRequest(2, 2), 3, outsideRange),
                Arguments.of(new UpdateTripAttractionVisitTimeRequest(null), 2,
                        "Set a valid visit duration for Garden in its attraction facts before changing its duration contribution."));
    }

    @Test
    void repairingAMembersContributionClearsItsMismatchWithoutAcknowledgingSourceChanges() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(5, 5));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/trips/1/attractions/1/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 2));
        var before = saved()
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(5))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings",
                        contains("PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].baselineVisitDuration",
                        equalTo(Map.of("minMinutes", 5, "maxMinutes", 5))))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].currentVisitDuration",
                        equalTo(Map.of("minMinutes", 2, "maxMinutes", 2))))
                .andReturn().getResponse().getContentAsString();
        var sourceNotice = mapper.readValue(before, GetItineraryResponse.class).changeNotices().getFirst();

        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());

        var after = saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:47+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("UNUSABLE_SOURCE_DURATION")))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(2))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.minMinutes").value(2))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.maxMinutes").value(2))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings").isEmpty())
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("PLANNED_LENGTH_CHANGED", "GROUP_CHANGED")))
                .andReturn().getResponse().getContentAsString();
        var updatedNotice = mapper.readValue(after, GetItineraryResponse.class).changeNotices().getFirst();
        assertThat(updatedNotice.sourceChanges()).isEqualTo(sourceNotice.sourceChanges());
        assertThat(updatedNotice.groupedSourceChanges()).isEqualTo(sourceNotice.groupedSourceChanges());
    }

    @ParameterizedTest
    @CsvSource({"0,10:05,10:35", "2,10:07,10:37"})
    void contributionGrowthUsesGapsAndRetainedTransfersAndShorteningDoesNotPullFollowingEntries(
            int transferMinutes, String nextStart, String nextEnd) throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        putFact("/trips/1/attractions/4/visit-time", visitDurationRequest(30, 30));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        var next = schedule(4L, TODAY, "10:04");
        putTransfer(host, next, walking(transferMinutes)).andExpect(status().isNoContent());
        checkItinerary();

        setContribution(host, 2, BigDecimal.valueOf(5)).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:05+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].minutes").value(transferMinutes))
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(next))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T" + nextStart + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T" + nextEnd + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(false));

        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:02+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].contributionMinutes", contains(2, 15)))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T" + nextStart + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T" + nextEnd + "+02:00"));
    }

    @ParameterizedTest
    @CsvSource(value = {
            "0|That timing conflicts with the fixed start of Gallery. Choose another clock or length.",
            "2|The 2-minute transfer from Market to Gallery does not fit. Adjust the transfer or the entry times."
    }, delimiter = '|')
    void aFixedFollowingStartRejectsTheEntireContributionEdit(int transferMinutes, String message) throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        putFact("/trips/1/attractions/4/visit-time", visitDurationRequest(30, 30));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        var next = schedule(4L, TODAY, "10:04");
        lock(next);
        putTransfer(host, next, walking(transferMinutes)).andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        setContribution(host, 2, BigDecimal.valueOf(5)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @CsvSource({"0,10:00", "2,10:02"})
    void removingAMemberUsesItsCorrectedContributionIncludingAnExplicitZero(int minutes, String end) throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(0, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        var host = schedule(1L, TODAY, "09:00");
        lock(host);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());

        setContribution(host, 2, BigDecimal.valueOf(minutes)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T" + end + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(minutes))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.minMinutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.maxMinutes").value(5));

        mockMvc.perform(delete(ITINERARY + "/entries/{host}/grouped-attractions/2", host)
                        .header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(3)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(15));
    }

    @Test
    void regroupingAndExtractionKeepTheCorrectedContributionAfterAnotherSourceChange() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));
        putFact("/trips/1/attractions/4/visit-time", visitDurationRequest(30, 30));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the side door."));
        var host = schedule(1L, TODAY, "09:00");
        var destination = schedule(4L, TODAY, "11:00");
        lock(host);
        lock(destination);
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));

        regroup(host, 2, destination).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(3)))
                .andExpect(jsonPath("$.days[0].entries[1].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T11:32+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].groupedAttractions[0].contributionMinutes").value(2))
                .andExpect(jsonPath("$.days[0].entries[1].groupedAttractions[0].tripNote").value("Use the side door."));

        extract(destination, 2, new ExtractGroupedAttractionRequest(TOMORROW, null, "14:00", null))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T11:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.days[1].entries[0].attractionId").value(2))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T14:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T14:02+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.days[1].entries[0].visitDuration.minMinutes").value(30))
                .andExpect(jsonPath("$.days[1].entries[0].visitDuration.maxMinutes").value(30))
                .andExpect(jsonPath("$.days[1].entries[0].tripNote").value("Use the side door."))
                .andExpect(jsonPath("$.changeNotices[?(@.subject == 'Garden')].sourceBaseline", contains("AT_LAST_CHECK")))
                .andExpect(jsonPath("$.changeNotices[?(@.subject == 'Garden')].sourceChanges[0].baselineVisitDuration",
                        contains(Map.of("minMinutes", 2, "maxMinutes", 5))));
    }

    @ParameterizedTest
    @CsvSource(value = {
            "NULL|{contributionMinutes = must not be null}",
            "-1|{wholeContribution = enter a non-negative whole contribution in minutes}",
            "1.5|{wholeContribution = enter a non-negative whole contribution in minutes}",
            "2147483648|{wholeContribution = enter a non-negative whole contribution in minutes}"
    }, delimiter = '|', nullValues = "NULL")
    void invalidContributionMinutesAreRejectedWithoutChangingSavedPlanning(BigDecimal minutes, String message)
            throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(0, 5));
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        setContribution(host, 2, minutes).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aContributionWriteIsScopedToTheMembersCurrentHost() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        putFact("/trips/1/attractions/4/visit-time", visitDurationRequest(30, 30));
        var host = schedule(1L, TODAY, "09:00");
        var otherHost = schedule(4L, TODAY, "11:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();

        setContribution(otherHost, 2, BigDecimal.valueOf(2)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The saved itinerary changed. Refresh it and review the group change again."));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void contributionGrowthPastTheTripBoundaryIsRejectedAtomically() throws Exception {
        seedTrip(TODAY, TODAY);
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 5));
        var host = schedule(1L, TODAY, "23:10");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        setContribution(host, 2, BigDecimal.valueOf(2)).andExpect(status().isNoContent());
        checkItinerary();
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(2, 10));
        var before = saved().andReturn().getResponse().getContentAsString();

        setContribution(host, 2, BigDecimal.valueOf(10)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Market would end after the trip, which ends on 2027-03-29."));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void removingAMemberSubtractsItsSavedContributionFromTheLatestTotal() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 45));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/4/visit-time", visitDurationRequest(10, 10));
        putFact("/trips/1/attractions/3/note", new UpdateTripAttractionNoteRequest("Use the west gate."));
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(4L, null, null, null)).andExpect(status().isNoContent());
        putFact(ITINERARY + "/entries/" + host + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(50)));
        checkItinerary();
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(15, 15));

        mockMvc.perform(delete(ITINERARY + "/entries/{id}/grouped-attractions/3", host)
                        .header("x-api-version", "1"))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:45+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(4)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(10))
                .andExpect(jsonPath("$.unscheduledAttractions[?(@.attractionId == 3)].tripNote",
                        contains("Use the west gate.")))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("PLANNED_LENGTH_CHANGED", "GROUP_CHANGED")));
    }

    @Test
    void removingAHostDissolvesTheConfirmedGroupWithoutPromotingOrReturningClosedMembers() throws Exception {
        seedTrip();
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        putFact("/attractions/3/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the garden gate."));
        var before = saved().andReturn().getResponse().getContentAsString();

        remove(host).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The saved itinerary changed. Refresh it and review the group change again."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        mockMvc.perform(delete(ITINERARY + "/entries/{id}", host).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RemoveItineraryEntryRequest(null, List.of(2L, 3L)))))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(1, 2, 4, 5)))
                .andExpect(jsonPath("$.unscheduledAttractions[?(@.attractionId == 2)].tripNote",
                        contains("Use the garden gate.")));
    }

    @Test
    void boardExclusionOfAHostDissolvesItsGroupAndKeepsTheOtherMembersOnTheTrip() throws Exception {
        seedTrip();
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        putFact("/attractions/3/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));
        checkItinerary();
        var incomplete = new ItineraryRemovalRequest(host, null, List.of(2L));
        var confirmed = new ItineraryRemovalRequest(host, null, List.of(2L, 3L));
        var before = saved().andReturn().getResponse().getContentAsString();

        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null, incomplete))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The saved itinerary changed. Refresh it and review the group change again."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null, confirmed))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.attractionId == 1)].attractionGroup", contains("EXCLUDED")))
                .andExpect(jsonPath("$[?(@.attractionId == 2 || @.attractionId == 3)].attractionId", contains(2, 3)));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 4, 5)))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED", "ATTRACTION_EXCLUDED")));
    }

    @Test
    void boardDeletionOfAMemberLeavesItsHostAndOtherMembersInPlace() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(5, 5));
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(10, 10));
        putFact("/trips/1/attractions/3/note", new UpdateTripAttractionNoteRequest("Use the west gate."));
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        var path = "/trips/1/attractions/2";

        mockMvc.perform(delete(path).header("x-api-version", "1"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("Confirm the itinerary consequences before removing or excluding a scheduled attraction."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
        mockMvc.perform(delete(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ItineraryRemovalRequest(host))))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].attractionId", contains(1, 3, 4, 5)));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:55+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(3)))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].tripNote").value("Use the west gate."));
    }

    @Test
    void deletingADishFromTheBoardMustConfirmItsMealMembership() throws Exception {
        seedTrip();
        putFact("/attractions/2/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.FOOD));
        var meal = addMealOnEmptyDay(TODAY, "12:00", "Bistro", 40);
        join(meal, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        var path = "/trips/1/attractions/2";

        mockMvc.perform(delete(path).header("x-api-version", "1")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Confirm the itinerary consequences before removing or excluding a scheduled attraction."));
        saved().andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[*].attractionId", contains(2)));
        mockMvc.perform(delete(path).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new ItineraryRemovalRequest(meal))))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(meal))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T12:40+02:00"))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(1, 3, 4, 5)))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("GROUP_CHANGED")));
    }

    @ParameterizedTest(name = "invalid visit duration correction: {0}")
    @MethodSource("invalidDurationCorrections")
    void schedulingAndGroupingRejectMalformedDurationCorrections(Object correction, String message) throws Exception {
        seedTrip();
        var host = schedule(1, TODAY, "09:00");
        putFact("/trips/1/attractions/3/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        var before = saved().andReturn().getResponse().getContentAsString();

        var member = mapper.createObjectNode().put("attractionId", 3);
        member.set("visitDuration", mapper.valueToTree(correction));
        var entry = member.deepCopy().put("date", TOMORROW.toString()).put("startTime", "12:00");
        mockMvc.perform(post(ITINERARY + "/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(entry)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        mockMvc.perform(post(ITINERARY + "/entries/{host}/grouped-attractions", host).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(member)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));

        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    private static Stream<Arguments> invalidDurationCorrections() {
        var invalidType = "Request body must contain valid JSON with the expected field types.";
        return Stream.of(
                Arguments.of(null, invalidType),
                Arguments.of("45m", invalidType),
                Arguments.of("", invalidType),
                Arguments.of("-30m", invalidType),
                Arguments.of("3-2h", invalidType),
                Arguments.of("about an hour", invalidType),
                Arguments.of("99999999999h", invalidType),
                Arguments.of(Map.of("minMinutes", "30", "maxMinutes", 45), invalidType),
                Arguments.of(Map.of("minMinutes", 30, "maxMinutes", 45.5), invalidType),
                Arguments.of(Map.of("minMinutes", 30), "{visitDuration.maxMinutes = must not be null}"),
                Arguments.of(Map.of("minMinutes", -1, "maxMinutes", 5),
                        "{visitDuration.minMinutes = must be greater than or equal to 0}"),
                Arguments.of(Map.of("minMinutes", 60, "maxMinutes", 45),
                        "{visitDuration.ordered = Maximum visit duration must be at least the minimum}"));
    }

    @ParameterizedTest
    @CsvSource({"0,09:45", "2,09:47"})
    void missingDurationIsCorrectedOnlyIfTheJoinFitsAndBecomesTheMemberBaseline(int maxMinutes, String endClock) throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 45));
        entityManager.createNativeQuery("UPDATE trip_attraction SET visit_duration_min_minutes = NULL, visit_duration_max_minutes = NULL WHERE id = 3").executeUpdate();
        var host = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "09:47");
        lock(garden);
        var before = saved().andReturn().getResponse().getContentAsString();

        join(host, new JoinItineraryAttractionRequest(3L, null, null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("Enter the required details to add this attraction."))
                .andExpect(jsonPath("$.schedulingInputs.requiredInputs", contains("VISIT_DURATION")));
        join(host, new JoinItineraryAttractionRequest(3L, null, new VisitDurationDTO(0, 5), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "That timing conflicts with the fixed start of Garden. Choose another clock or length."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        join(host, new JoinItineraryAttractionRequest(3L, null, new VisitDurationDTO(0, maxMinutes), null))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.changeNotices").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T" + endClock + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.minMinutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration.maxMinutes").value(maxMinutes))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(maxMinutes));
        var checkBeforeSourceChange = readCheckRequest();
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(5, 5));
        submitCheck(checkBeforeSourceChange)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        saved().andExpect(jsonPath("$.changeNotices[0].entryId").value(host))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceBaseline").value("WHEN_SCHEDULED"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].baselineVisitDuration",
                        equalTo(Map.of("minMinutes", 0, "maxMinutes", maxMinutes))))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T" + endClock + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(maxMinutes))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings",
                        contains("PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void groupingSchedulesEachAttractionOnceAndRejectsNestedOrIneligibleAttractions() throws Exception {
        seedTrip();
        var host = schedule(1L, TODAY, "09:00");
        var other = schedule(2L, TOMORROW, "09:00");
        join(host, new JoinItineraryAttractionRequest(3L, null, null, null)).andExpect(status().isNoContent());
        putFact("/trips/1/attractions/4/group", new UpdateAttractionGroupRequest(TripAttractionGroupDTO.EXCLUDED, null));
        var before = saved().andReturn().getResponse().getContentAsString();

        join(other, new JoinItineraryAttractionRequest(1L, host, null, null))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("An entry cannot join itself or join another entry while it hosts grouped attractions."));
        join(other, new JoinItineraryAttractionRequest(2L, other, null, null))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("An entry cannot join itself or join another entry while it hosts grouped attractions."));
        join(other, new JoinItineraryAttractionRequest(3L, null, null, null))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("This attraction is already in the itinerary."));
        postSchedule(new ScheduleAttractionRequest(3L, TOMORROW, "20:00", null, null))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("This attraction is already in the itinerary."));
        join(other, new JoinItineraryAttractionRequest(4L, null, null, null))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Only attractions on the Top Attractions or Secondary Spots board that are not permanently closed can be added."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @EnumSource(TransferMode.class)
    void savingAnExplicitZeroTransferReplacesTheMissingTransferWarning(TransferMode mode) throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        saved().andExpect(jsonPath("$.days[0].entries[0].warnings", contains("MISSING_TRANSFER")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist());

        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                mode, BigDecimal.ZERO, "Across the square"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        saved().andExpect(jsonPath("$.days[0].entries[0].warnings").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.toEntryId").value(garden))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].mode").value(mode.name()))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].minutes").value(0))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].distanceKm").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.note").value("Across the square"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T13:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].warnings").isEmpty());
    }

    @Test
    void transfersConsumeTheGapBeforePushingAndNeverMoveAFixedStart() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(30, 60));
        var market = schedule(1L, TODAY, "09:00");
        putFact(ITINERARY + "/entries/" + market + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(30)));
        var garden = schedule(2L, TODAY, "10:00");
        var park = schedule(3L, TODAY, "12:30");
        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        putTransfer(garden, park, walking(55)).andExpect(status().isNoContent());

        putFact(ITINERARY + "/entries/" + market + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(45)));
        saved().andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:45+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T10:00+02:00"));
        lock(park);
        var before = saved().andReturn().getResponse().getContentAsString();

        mockMvc.perform(put(ITINERARY + "/entries/{id}/planned-length", market)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(60)))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The 55-minute transfer from Garden to Park does not fit. Adjust the transfer or the entry times."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        putFact(ITINERARY + "/entries/" + park + "/fixed-start", new UpdateItineraryEntryFixedStartRequest(false));
        putFact(ITINERARY + "/entries/" + market + "/planned-length",
                new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(60)));
        saved().andExpect(jsonPath("$.days[0].entries[*].timing.start", contains(
                        "2027-03-29T09:00+02:00", "2027-03-29T10:10+02:00", "2027-03-29T12:35+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].minutes").value(10))
                .andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer.steps[0].minutes").value(55));
    }

    @Test
    void aPositiveTransferDoesNotFitBetweenFixedBriefStopsAtTheSameMinute() throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(0, 0));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(0, 0));
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "09:00");
        lock(market);
        lock(garden);
        var before = saved().andReturn().getResponse().getContentAsString();

        putTransfer(market, garden, walking(1)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The 1-minute transfer from Market to Garden does not fit. Adjust the transfer or the entry times."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aTransferCanExceedTwentyFourHoursWhenItFits() throws Exception {
        var longDay = LocalDate.parse("2027-10-31");
        seedTrip(longDay, longDay);
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(0, 0));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(0, 0));
        var market = schedule(1L, longDay, "00:00");
        var garden = schedule(2L, longDay, "23:59");
        lock(garden);

        putTransfer(market, garden, new UpdateItineraryTransferRequest(TransferMode.TRAIN,
                BigDecimal.valueOf(1470), "R".repeat(512)))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].minutes").value(1470))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.note").value("R".repeat(512)))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-10-31T23:59+01:00"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            0.5 | 0   |        | {steps[0].wholeMinutes = enter non-negative whole transfer minutes}
            0   | 513 |        | {note = size must be between 0 and 512}
            10  | 0   | -0.001 | {steps[0].distanceKm = must be greater than or equal to 0}
            10  | 0   | 0.0001 | {steps[0].distanceKm = numeric value out of bounds (<9 digits>.<3 digits> expected)}
            """)
    void invalidTransferFieldsAreRejectedWithoutTruncation(BigDecimal minutes, int noteLength, BigDecimal distance,
                                                            String message) throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");

        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                TransferMode.WALKING, minutes, "R".repeat(noteLength), null, distance))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(message));
        saved().andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist());
    }

    @Test
    void checkingCanAcceptMissingTravelButAddingEditingAndRemovingItRequireAnotherCheck() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        checkItinerary();
        var checked = saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("MISSING_TRANSFER")))
                .andReturn().getResponse().getContentAsString();
        var staleCheck = new CheckItineraryRequest(mapper.readValue(checked, GetItineraryResponse.class).checkContext());
        saved().andExpect(content().json(checked, JsonCompareMode.STRICT));

        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("TRANSFER_CHANGED")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].distanceKm").doesNotExist());
        submitCheck(staleCheck).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"));
        checkItinerary();
        checked = saved().andReturn().getResponse().getContentAsString();
        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        saved().andExpect(content().json(checked, JsonCompareMode.STRICT));

        putTransfer(market, garden, new UpdateItineraryTransferRequest(
                TransferMode.BUS, BigDecimal.TEN, null)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer.steps[0].mode").value("BUS"));
        checkItinerary();

        mockMvc.perform(delete(ITINERARY + "/transfers/{fromEntryId}/{toEntryId}", market, garden)
                        .header("x-api-version", "1"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("MISSING_TRANSFER")))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T13:00+02:00"));
    }

    @Test
    void insertingFromThePoolListsOnlyTheTransferToRemoveAndKeepsAllClocks() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        var gallery = schedule(4L, TODAY, "16:00");
        putTransfer(market, garden, walking(60)).andExpect(status().isNoContent());
        putTransfer(garden, gallery, walking(10)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        var transfer = mapper.readValue(before, GetItineraryResponse.class).days().getFirst().entries().getFirst()
                .outgoingTransfer();

        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "11:00", null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[0].fromName").value("Market"))
                .andExpect(jsonPath("$.transfersToRemove[0].toName").value("Garden"))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.steps[0].minutes").value(60));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        postSchedule(new ScheduleAttractionRequest(3L, TODAY, "11:00", null, null, null, List.of(transfer)))
                .andExpect(status().isNoContent());
        var inserted = saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Park", "Garden", "Gallery")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start", contains(
                        "2027-03-29T09:00+02:00", "2027-03-29T11:00+02:00", "2027-03-29T13:00+02:00", "2027-03-29T16:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[1].outgoingTransfer").doesNotExist())
                .andExpect(jsonPath("$.days[0].entries[2].outgoingTransfer.toEntryId").value(gallery))
                .andReturn().getResponse().getContentAsString();
        var park = mapper.readValue(inserted, GetItineraryResponse.class).days().getFirst().entries().get(1);
        remove(park.entryId()).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].warnings", contains("MISSING_TRANSFER")))
                .andExpect(jsonPath("$.days[0].entries[0].outgoingTransfer").doesNotExist());
    }

    @Test
    void anEarlierStartReviewsOnlyTheTransfersDisconnectedAtBothPositions() throws Exception {
        seedTrip();
        var market = schedule(1, TODAY, "07:00");
        var garden = schedule(2, TODAY, "11:00");
        var park = schedule(3, TODAY, "13:00");
        var gallery = schedule(4, TODAY, "16:00");
        var lookout = schedule(5, TODAY, "19:00");
        putTransfer(market, garden, walking(5)).andExpect(status().isNoContent());
        putTransfer(garden, park, walking(10)).andExpect(status().isNoContent());
        putTransfer(park, gallery, walking(15)).andExpect(status().isNoContent());
        putTransfer(gallery, lookout, walking(20)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        var path = ITINERARY + "/entries/" + gallery + "/start";

        mockMvc.perform(put(path).header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("09:00"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage").value("Review and confirm the transfers this change would remove."))
                .andExpect(jsonPath("$.transfersToRemove[*].fromName", contains("Market", "Park", "Gallery")))
                .andExpect(jsonPath("$.transfersToRemove[*].toName", contains("Garden", "Gallery", "Lookout")));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var entries = mapper.readValue(before, GetItineraryResponse.class).days().getFirst().entries();
        var removals = List.of(entries.getFirst().outgoingTransfer(), entries.get(2).outgoingTransfer(),
                entries.get(3).outgoingTransfer());
        putFact(path, new UpdateItineraryEntryStartRequest("09:00", removals));

        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Gallery", "Garden", "Park", "Lookout")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start", contains("2027-03-29T07:00+02:00",
                        "2027-03-29T09:00+02:00", "2027-03-29T11:00+02:00", "2027-03-29T13:00+02:00", "2027-03-29T19:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[*].outgoingTransfer.toEntryId", contains(park.intValue())));
    }

    @ParameterizedTest(name = "Belgrade {0} to {2} before the remapped 12:00 destination")
    @CsvSource({
            "09:00, 90, 10:30",
            "10:00, 90, 11:30",
            "11:30, 30, 12:00"
    })
    void anEarlierStartThatDisconnectsAZoneChoiceReviewsTheNewOrderAndClocksTogether(
            String clock, int minutes, String expectedEnd) throws Exception {
        seedTrip();
        putFact("/trips/1/attractions/3/visit-time", visitDurationRequest(minutes, minutes));
        var market = schedule(1, TODAY, "07:00");
        var garden = schedule(2, TODAY, "12:00");
        var park = schedule(3, TODAY, "15:00");
        var train = new UpdateItineraryTransferRequest(TransferMode.TRAIN, BigDecimal.TEN, null, "Europe/Athens");
        var approval = zoneApproval(requiresZoneReview(putTransfer(market, garden, train)));
        mockMvc.perform(put(ITINERARY + "/transfers/{from}/{to}", market, garden)
                        .header("x-api-version", "1").headers(zoneReviewHeader(approval))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(train)))
                .andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();
        var path = ITINERARY + "/entries/" + park + "/start";
        var edit = mapper.writeValueAsString(new UpdateItineraryEntryStartRequest(clock));
        var expectedStart = TODAY + "T" + clock + "+02:00";

        var preview = requiresZoneReview(mockMvc.perform(put(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(edit)))
                .andExpect(jsonPath("$.zonePreview.entries[*].name", contains("Market", "Park", "Garden")))
                .andExpect(jsonPath("$.zonePreview.entries[0].beforeTransfer.destinationZone").value("Europe/Athens"))
                .andExpect(jsonPath("$.zonePreview.entries[0].afterTransfer").doesNotExist())
                .andExpect(jsonPath("$.zonePreview.entries[1].after.start").value(expectedStart));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        mockMvc.perform(put(path).header("x-api-version", "1").headers(zoneReviewHeader(zoneApproval(preview)))
                        .contentType(MediaType.APPLICATION_JSON).content(edit))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Park", "Garden")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start", contains(
                        "2027-03-29T07:00+02:00", expectedStart, "2027-03-29T12:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value(TODAY + "T" + expectedEnd + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[*].outgoingTransfer").isEmpty());
    }

    @Test
    void reorderingCannotChangeAnotherEndClockAcrossDaylightSaving() throws Exception {
        var saturday = LocalDate.of(2027, 3, 27);
        var sunday = saturday.plusDays(1);
        seedTrip(saturday, sunday);
        entityManager.createNativeQuery("""
                UPDATE trip_attraction SET visit_duration_min_minutes = 40, visit_duration_max_minutes = 40
                WHERE attraction_id = 3
                """).executeUpdate();
        var market = schedule(1, saturday, "07:00");
        var garden = schedule(2, saturday, "12:00");
        var train = new UpdateItineraryTransferRequest(TransferMode.TRAIN, BigDecimal.TEN, null, "Europe/London");
        var approval = zoneApproval(requiresZoneReview(putTransfer(market, garden, train)));
        mockMvc.perform(put(ITINERARY + "/transfers/{from}/{to}", market, garden)
                        .header("x-api-version", "1").headers(zoneReviewHeader(approval))
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(train)))
                .andExpect(status().isNoContent());
        schedule(3, sunday, "00:50");
        var before = saved().andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-28T02:30+01:00"))
                .andReturn().getResponse().getContentAsString();

        mockMvc.perform(put(ITINERARY + "/entries/{id}/start", garden).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateItineraryEntryStartRequest("04:00"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("That timing conflicts with Park. Choose another clock or length."))
                .andExpect(jsonPath("$.zonePreview.approval").doesNotExist())
                .andExpect(jsonPath("$.zonePreview.entries[?(@.name == 'Park')].after.end",
                        contains("2027-03-28T01:30+01:00")));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void movingAcrossDaysDisclosesBothFormerNeighboursAndTheTransferAtTheDestination() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        var park = schedule(3L, TODAY, "17:00");
        var gallery = schedule(4L, TOMORROW, "09:00");
        var lookout = schedule(5L, TOMORROW, "13:00");
        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        putTransfer(garden, park, walking(20)).andExpect(status().isNoContent());
        putTransfer(gallery, lookout, walking(30)).andExpect(status().isNoContent());
        var before = saved().andReturn().getResponse().getContentAsString();

        move(garden, TOMORROW, lookout).andExpect(status().isConflict())
                .andExpect(jsonPath("$.transfersToRemove[*].fromName", contains("Market", "Garden", "Gallery")))
                .andExpect(jsonPath("$.transfersToRemove[*].toName", contains("Garden", "Park", "Lookout")));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var snapshot = mapper.readValue(before, GetItineraryResponse.class);
        var transfersToRemove = List.of(snapshot.days().getFirst().entries().getFirst().outgoingTransfer(),
                snapshot.days().getFirst().entries().get(1).outgoingTransfer(),
                snapshot.days().get(1).entries().getFirst().outgoingTransfer());
        move(garden, new MoveItineraryEntryRequest(TOMORROW, lookout, null, transfersToRemove))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Market", "Park")))
                .andExpect(jsonPath("$.days[1].entries[*].name", contains("Gallery", "Garden", "Lookout")))
                .andExpect(jsonPath("$.days[1].entries[1].timing.start").value("2027-03-30T10:30+02:00"))
                .andExpect(jsonPath("$.days[*].entries[*].outgoingTransfer").isEmpty());
    }

    @Test
    void entryRemovalAndBoardExclusionRequireTheCurrentTransferDetails() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        var park = schedule(3L, TODAY, "17:00");
        putTransfer(market, garden, walking(10)).andExpect(status().isNoContent());
        putTransfer(garden, park, walking(20)).andExpect(status().isNoContent());
        checkItinerary();
        var before = saved().andReturn().getResponse().getContentAsString();
        var entries = mapper.readValue(before, GetItineraryResponse.class).days().getFirst().entries();

        remove(garden).andExpect(status().isConflict())
                .andExpect(jsonPath("$.transfersToRemove[*].fromName", contains("Market", "Garden")));
        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null,
                new ItineraryRemovalRequest(market, List.of(
                        new ItineraryTransferDTO(market, garden, TransferMode.WALKING, 11, null)))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.steps[0].minutes").value(10))
                .andExpect(jsonPath("$.transfersToRemove[0].transfer.steps[0].distanceKm").doesNotExist());
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null,
                new ItineraryRemovalRequest(market, List.of(entries.getFirst().outgoingTransfer()))))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete(ITINERARY + "/entries/{id}", garden)
                        .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new RemoveItineraryEntryRequest(
                                List.of(entries.get(1).outgoingTransfer())))))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].name", contains("Park")))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 4, 5)));
    }

    @Test
    void changingTheStartOfAnItemAfterAFlightMovesItIntoTheFreeMorning() throws Exception {
        seedTrip();
        var route = new TransportRouteDTO(TransportMode.FLIGHT, "Vienna", "Dublin");
        addItem(new AddItineraryItemRequest(TODAY, null, "15:50", "Europe/Vienna", ItineraryItemKind.TRANSPORT,
                null, null, new TransportItemFields(route, BigDecimal.valueOf(110), true, null)))
                .andExpect(status().isNoContent());
        var flight = mapper.readValue(saved().andReturn().getResponse().getContentAsString(), GetItineraryResponse.class)
                .days().getFirst().entries().getFirst().entryId();
        addItem(new AddItineraryItemRequest(TODAY, flight, null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("Pack", BigDecimal.valueOf(30), true, "Bring passport"), null))
                .andExpect(status().isNoContent());
        var original = saved().andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T17:40+02:00"))
                .andReturn().getResponse().getContentAsString();
        var pack = mapper.readValue(original, GetItineraryResponse.class).days().getFirst().entries().getLast().entryId();

        putFact(ITINERARY + "/entries/" + pack + "/start", new UpdateItineraryEntryStartRequest("04:00"));

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(pack))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].note").value("Bring passport"))
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(flight))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start",
                        contains("2027-03-29T04:00+02:00", "2027-03-29T15:50+02:00")))
                .andExpect(jsonPath("$.days[0].entries[*].timing.end",
                        contains("2027-03-29T04:30+02:00", "2027-03-29T17:40+02:00")));
    }

    @ParameterizedTest(name = "Vienna {0} to {1} before the 15:50 flight")
    @CsvSource({"04:00, 04:30", "15:20, 15:50"})
    void anEarlierStartUsesTheZoneBeforeTheFlight(String start, String end) throws Exception {
        seedTrip();
        var route = new TransportRouteDTO(TransportMode.FLIGHT, "Vienna", "Dublin", "Europe/Dublin");
        var departure = addJourneyAndReload(TODAY, "15:50", "Europe/Vienna", route, 170);
        var flight = mapper.readValue(departure.andReturn().getResponse().getContentAsString(), GetItineraryResponse.class)
                .days().getFirst().entries().getFirst().entryId();
        addItem(new AddItineraryItemRequest(TODAY, flight, null, null, ItineraryItemKind.OTHER,
                new ItineraryItemFields("Pack", BigDecimal.valueOf(30), false, null), null))
                .andExpect(status().isNoContent());
        var original = saved().andExpect(jsonPath("$.days[0].entries[1].timing.zone").value("Europe/Dublin"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T17:40+01:00"))
                .andReturn().getResponse().getContentAsString();
        var pack = mapper.readValue(original, GetItineraryResponse.class).days().getFirst().entries().getLast().entryId();

        putFact(ITINERARY + "/entries/" + pack + "/start", new UpdateItineraryEntryStartRequest(start));

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(pack))
                .andExpect(jsonPath("$.days[0].entries[0].timing.zone").value("Europe/Vienna"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T" + start + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T" + end + "+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].entryId").value(flight))
                .andExpect(jsonPath("$.days[0].entries[1].timing.start").value("2027-03-29T15:50+02:00"))
                .andExpect(jsonPath("$.days[0].entries[1].timing.end").value("2027-03-29T17:40+01:00"));
    }

    @Test
    void movingToTheBeginningPreservesTheFirstVisitsClockAndTheMovedVisitIdentity() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");

        move(garden, TODAY, market).andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost" + ITINERARY))
                .andExpect(content().string(""));

        saved().andExpect(jsonPath("$.days[0].entries[*].entryId", contains(garden.intValue(), market.intValue())))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start",
                        contains("2027-03-29T07:30+02:00", "2027-03-29T09:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(false))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(3, 4, 5)));
    }

    @Test
    void aMoveToTheCurrentPositionPreservesTheGapAndTheCheck() throws Exception {
        seedTrip();
        schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        checkItinerary();
        var checked = saved().andReturn().getResponse().getContentAsString();

        move(garden, TODAY, null).andExpect(status().isNoContent());

        saved().andExpect(content().json(checked, JsonCompareMode.STRICT));
    }

    @Test
    void movingAcrossDaysConsumesOnlyTheNecessaryGapAndGroupsRepeatedMoves() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        schedule(2L, TODAY, "13:00");
        var garden = schedule(3L, TOMORROW, "10:00");
        var gallery = schedule(4L, TOMORROW, "12:00");
        schedule(5L, TOMORROW, "16:00");
        checkItinerary();

        move(market, TOMORROW, gallery).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[*].timing.start", contains("2027-03-29T13:00+02:00")))
                .andExpect(jsonPath("$.days[1].entries[*].timing.start", contains("2027-03-30T10:00+02:00",
                        "2027-03-30T11:30+02:00", "2027-03-30T13:00+02:00", "2027-03-30T16:00+02:00")));

        move(market, TOMORROW, garden).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T08:30+02:00"))
                .andExpect(jsonPath("$.days[1].entries[2].entryId").value(gallery))
                .andExpect(jsonPath("$.days[1].entries[2].timing.start").value("2027-03-30T13:00+02:00"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].entryId").value(market))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_MOVED", "FOLLOWING_STARTS_PUSHED")));
    }

    @Test
    void emptyDestinationOffersBothRepeatedStartsWithoutWritingUntilOneIsChosen() throws Exception {
        var beforeClockChange = LocalDate.parse("2027-10-30");
        var clockChange = LocalDate.parse("2027-10-31");
        seedTrip(beforeClockChange, clockChange);
        var market = schedule(1L, beforeClockChange, "02:00");
        var beforeMove = saved().andReturn().getResponse().getContentAsString();

        move(market, clockChange, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value("This start clock occurs twice. Choose which occurrence to use."))
                .andExpect(jsonPath("$.moveStartChoices.offsets", contains("+02:00", "+01:00")));
        saved().andExpect(content().json(beforeMove, JsonCompareMode.STRICT));

        move(market, new MoveItineraryEntryRequest(clockChange, null, "+01:00"))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-10-31T02:00+01:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-10-31T03:30+01:00"));
    }

    @Test
    void fixedEntryUsesTheOnlyRepeatedStartThatFitsTheChosenPosition() throws Exception {
        var beforeClockChange = LocalDate.parse("2027-10-30");
        var clockChange = LocalDate.parse("2027-10-31");
        seedTrip(beforeClockChange, clockChange);
        var market = schedule(1L, beforeClockChange, "02:00");
        lock(market);
        var garden = schedule(2L, clockChange, "00:45");
        lock(garden);

        move(market, clockChange, null).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[1].entries[1].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[1].fixedStart").value(true))
                .andExpect(jsonPath("$.days[1].entries[1].timing.start").value("2027-10-31T02:00+01:00"));
    }

    @Test
    void poolGapAtTheSecondOccurrenceUsesTheSuggestedInstantWithoutMovingTheSavedEntry() throws Exception {
        var clockChange = LocalDate.parse("2027-10-31");
        seedTrip(clockChange, clockChange);
        var market = schedule(1L, clockChange, "01:45");
        var request = new ScheduleAttractionRequest(2L, clockChange, "02:15", null, null, "+01:00");

        mockMvc.perform(post(ITINERARY + "/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[0].entries[*].timing.start",
                        contains("2027-10-31T01:45+02:00", "2027-10-31T02:15+01:00")))
                .andExpect(jsonPath("$.days[0].entries[1].timing.repeatedStart").value(true));
    }

    @Test
    void fixedEntryKeepsItsClockOnAnEmptyDateAndIsRejectedInTheWrongPosition() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        schedule(2L, TODAY, "11:00");
        lock(market);

        move(market, TOMORROW, null).andExpect(status().isNoContent());
        var accepted = saved().andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T09:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].timing.end").value("2027-03-30T10:30+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].fixedStart").value(true))
                .andReturn().getResponse().getContentAsString();

        move(market, TODAY, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The move conflicts with Garden. Choose another position or day."));
        saved().andExpect(content().json(accepted, JsonCompareMode.STRICT));
    }

    @Test
    void moveCannotPushAFixedStartEvenAfterAnUnlockedEntryWouldMove() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        schedule(2L, TOMORROW, "09:00");
        var garden = schedule(3L, TOMORROW, "10:45");
        var gallery = schedule(4L, TOMORROW, "12:20");
        lock(gallery);
        var before = saved().andReturn().getResponse().getContentAsString();

        move(market, TOMORROW, garden).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The move conflicts with the fixed start of Gallery. Choose another position or day."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void removingTheLastCheckedEntryReturnsItToThePoolAndKeepsAnUnlinkedSummary() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        checkItinerary();

        remove(market).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(1, 2, 3, 4, 5)))
                .andExpect(jsonPath("$.lastCheckedAt").exists())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].entryId").doesNotExist())
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Market"))
                .andExpect(jsonPath("$.changeNotices[0].date").value(TODAY.toString()))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED")));

        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void removingAClosedEntryLeavesItOutOfThePoolAndDoesNotPullTheNextEntryEarlier() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        entityManager.createNativeQuery("UPDATE attraction SET permanently_closed_at = now() WHERE id = 1")
                .executeUpdate();

        remove(market).andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(garden))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T13:00+02:00"))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(3, 4, 5)));
    }

    @Test
    void removingAScheduledAttractionFromTheTripKeepsOneRemovalSummary() throws Exception {
        seedTrip();
        var market = schedule(1L, TOMORROW, "09:00");
        var garden = schedule(2L, TOMORROW, "13:00");
        checkItinerary();
        var itineraryRemoval = new ItineraryRemovalRequest(market);

        mockMvc.perform(delete("/trips/1/attractions/1").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(itineraryRemoval)))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].attractionId", contains(2, 3, 4, 5)));
        saved().andExpect(jsonPath("$.days[1].entries[*].entryId", contains(garden.intValue())))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T13:00+02:00"))
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(3, 4, 5)))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].entryId").doesNotExist())
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Market"))
                .andExpect(jsonPath("$.changeNotices[0].date").value(TOMORROW.toString()))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED", "REMOVED_FROM_TRIP")));
    }

    @Test
    void boardExclusionWithPreMoveItineraryRemovalRemovesTheVisitAndReinclusionRestoresOnlyThePoolEntry() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        checkItinerary();
        var itineraryRemoval = new ItineraryRemovalRequest(market);
        move(market, TOMORROW, null).andExpect(status().isNoContent());

        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null, itineraryRemoval))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.attractionId == 1)].attractionGroup", contains("EXCLUDED")));
        saved().andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 3, 4, 5)))
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].date").value(TOMORROW.toString()))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED", "ATTRACTION_EXCLUDED")));

        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.SECONDARY, null, null))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[*].entries[*]").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 3, 4, 5, 1)));
    }

    @Test
    void excludingWithTheItineraryRemovalOfAReplacedEntryRequiresANewOne() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var oldItineraryRemoval = new ItineraryRemovalRequest(market);
        remove(market).andExpect(status().isNoContent());
        var rescheduledMarket = schedule(1L, TODAY, "09:00");
        var before = saved().andReturn().getResponse().getContentAsString();

        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null, oldItineraryRemoval))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_HAS_DEPENDENCIES"))
                .andExpect(jsonPath("$.errorMessage")
                        .value("The itinerary consequences changed. Review them and confirm the board change again."));
        saved().andExpect(content().json(before, JsonCompareMode.STRICT));

        var newItineraryRemoval = new ItineraryRemovalRequest(rescheduledMarket);
        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.EXCLUDED, null, null, newItineraryRemoval))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.attractionId == 1)].attractionGroup", contains("EXCLUDED")));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 3, 4, 5)));
    }

    @Test
    void groupUpdateToExcludedWithItsItineraryRemovalBeforeTheFirstCheckRemovesTheVisitWithoutAPoolEntryOrChangeNotice() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var itineraryRemoval = new ItineraryRemovalRequest(market);
        var request = new UpdateAttractionGroupRequest(TripAttractionGroupDTO.EXCLUDED, itineraryRemoval);

        mockMvc.perform(put("/trips/1/attractions/1/group").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.attractionId == 1)].attractionGroup", contains("EXCLUDED")));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(2, 3, 4, 5)))
                .andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void movingBetweenEligibleColumnsAndChangingMustVisitKeepTheExistingEntryOrderAndInterval() throws Exception {
        seedTrip();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");
        lock(market);

        moveOnBoard(new MoveAttractionOnBoardRequest(TripAttractionGroupDTO.SECONDARY, null, null))
                .andExpect(status().isNoContent());
        assertSourceChanges(new SourceChange(IMPORTANCE, "MUST_SEE", "FIT_IN_NEARBY", false));

        mockMvc.perform(put("/trips/1/attractions/1/must-visit").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(new UpdateTripAttractionMustVisitRequest(false))))
                .andExpect(status().isNoContent());

        saved().andExpect(jsonPath("$.days[0].entries[*].entryId", contains(market.intValue(), garden.intValue())))
                .andExpect(jsonPath("$.days[0].entries[0].attractionGroup").value("SECONDARY"))
                .andExpect(jsonPath("$.days[0].entries[0].mustVisit").value(false))
                .andExpect(jsonPath("$.days[0].entries[0].fixedStart").value(true))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:30+02:00"));
        assertSourceChanges(new SourceChange(MUST_VISIT, "YES", "NO", false),
                new SourceChange(IMPORTANCE, "MUST_SEE", "IF_PASSING_BY", false));
    }

    @Test
    void changingTheHostAndMemberEstimatesDoesNotChangeEitherAllocation() throws Exception {
        seedTrip(TODAY, TODAY, 2);
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        var entryId = schedule(1L, TODAY, "09:00");
        join(entryId, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries[0].visitDuration.minMinutes").value(90))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.maxMinutes").value(90))
                .andExpect(jsonPath("$.days[0].entries[0].warnings").isEmpty());

        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(120, 180));
        putFact("/trips/1/attractions/2/visit-time", new UpdateTripAttractionVisitTimeRequest(null));

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(entryId.intValue()))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.minMinutes").value(120))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.maxMinutes").value(180))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T11:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].contributionMinutes").value(30))
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].visitDuration").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[0].groupedAttractions[0].warnings", contains("UNUSABLE_SOURCE_DURATION")))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].field").value("VISIT_DURATION"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baselineVisitDuration",
                        equalTo(Map.of("minMinutes", 90, "maxMinutes", 90))))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].currentVisitDuration",
                        equalTo(Map.of("minMinutes", 120, "maxMinutes", 180))))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].baselineVisitDuration",
                        equalTo(Map.of("minMinutes", 30, "maxMinutes", 30))))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].currentVisitDuration")
                        .doesNotHaveJsonPath());
    }

    @Test
    void completeWorkingHoursRoundTripOnTheBoardAndForEveryItineraryRole() throws Exception {
        var first = LocalDate.parse("2027-06-24");
        seedTrip(first, LocalDate.parse("2027-07-06"), 3);
        var hours = WorkingHoursFixtures.nightMuseum();
        var request = new UpdateTripAttractionWorkingHoursRequest(hours);
        putFact("/trips/1/attractions/1/working-hours", request);
        putFact("/trips/1/attractions/2/working-hours", request);
        putFact("/trips/1/attractions/3/working-hours", request);
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(45, 60));
        var host = schedule(1L, first, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        entityManager.flush();
        entityManager.clear();

        var expected = mapper.valueToTree(hours);
        var board = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var attractions = mapper.readTree(board);
        assertThat(attractions.at("/0/workingHours")).isEqualTo(expected);
        assertThat(attractions.at("/1/workingHours")).isEqualTo(expected);
        assertThat(attractions.at("/2/workingHours")).isEqualTo(expected);

        var readBack = saved()
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration", equalTo(Map.of("minMinutes", 45, "maxMinutes", 60))))
                .andReturn().getResponse().getContentAsString();
        var itinerary = mapper.readTree(readBack);
        assertThat(itinerary.at("/days/0/entries/0/workingHours")).isEqualTo(expected);
        assertThat(itinerary.at("/days/0/entries/0/groupedAttractions/0/workingHours")).isEqualTo(expected);
        assertThat(itinerary.at("/unscheduledAttractions/0/workingHours")).isEqualTo(expected);
    }

    @Test
    void aWeekReplacementKeepsTheSuppliedSeasonAndOutOfTripExceptionButDoesNotRestoreRemovedRules() throws Exception {
        var first = LocalDate.parse("2027-06-24");
        seedTrip(first, LocalDate.parse("2027-07-06"), 1);
        var path = "/trips/1/attractions/1/working-hours";
        var nightMuseum = WorkingHoursFixtures.nightMuseum();
        var exceptions = Map.of("2027-07-02", new WorkingDayDTO("CLOSED", null),
                "2027-07-07", new WorkingDayDTO("UNKNOWN", null));
        putFact(path, new UpdateTripAttractionWorkingHoursRequest(
                new WorkingHoursDTO(nightMuseum.week(), nightMuseum.season(), exceptions)));

        var nextWeek = new EnumMap<>(nightMuseum.week());
        nextWeek.put(java.time.DayOfWeek.TUESDAY, new WorkingDayDTO("CLOSED", null));
        var edited = new WorkingHoursDTO(nextWeek, nightMuseum.season(), exceptions);
        putFact(path, new UpdateTripAttractionWorkingHoursRequest(edited));
        entityManager.flush();
        entityManager.clear();
        var reopened = saved().andReturn().getResponse().getContentAsString();
        assertThat(mapper.readTree(reopened).at("/unscheduledAttractions/0/workingHours")).isEqualTo(mapper.valueToTree(edited));

        putFact(path, new UpdateTripAttractionWorkingHoursRequest(
                new WorkingHoursDTO(nextWeek, null, Map.of("2027-07-02", exceptions.get("2027-07-02")))));
        entityManager.flush();
        entityManager.clear();
        saved().andExpect(jsonPath("$.unscheduledAttractions[0].workingHours.season").value(nullValue()))
                .andExpect(jsonPath("$.unscheduledAttractions[0].workingHours.exceptions", equalTo(Map.of("2027-07-02", Map.of("state", "CLOSED")))));
    }

    @Test
    void tripDateChangesMoveTheEntryWithoutMovingOrWideningItsHoursCalendar() throws Exception {
        var first = LocalDate.parse("2027-06-24");
        var last = LocalDate.parse("2027-07-06");
        var extendedLast = LocalDate.parse("2027-07-08");
        seedTrip(first, last, 1);
        var path = "/trips/1/attractions/1/working-hours";
        var original = WorkingHoursFixtures.nightMuseum();
        putFact(path, new UpdateTripAttractionWorkingHoursRequest(original));
        schedule(1L, first, "10:00");

        putFact("/trips/1/range", new UpdateTripRangeRequest(first, extendedLast));
        assertMuseumCalendar(original, "2027-06-24");

        var extended = new WorkingHoursDTO(original.week(), original.season(), Map.of(
                "2027-07-02", original.exceptions().get("2027-07-02"),
                "2027-07-07", new WorkingDayDTO(null, List.of(new OpeningPeriodDTO("11:00", "15:00", null, null)))));
        putFact(path, new UpdateTripAttractionWorkingHoursRequest(extended));
        putFact("/trips/1/range", new UpdateTripRangeRequest(first, last));
        assertMuseumCalendar(extended, "2027-06-24");

        var week = new EnumMap<>(extended.week());
        week.put(java.time.DayOfWeek.TUESDAY, new WorkingDayDTO("CLOSED", null));
        var edited = new WorkingHoursDTO(week, extended.season(), extended.exceptions());
        putFact(path, new UpdateTripAttractionWorkingHoursRequest(edited));
        putFact("/trips/1/range", new UpdateTripRangeRequest(first, extendedLast));
        assertMuseumCalendar(edited, "2027-06-24");

        var shiftedFirst = first.plusDays(1);
        var shiftedLast = extendedLast.plusDays(1);
        var impact = mockMvc.perform(get("/trips/1/range/impact").header("x-api-version", "1")
                        .param("fromDate", shiftedFirst.toString()).param("toDate", shiftedLast.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.intent").value("SHIFT"))
                .andExpect(jsonPath("$.blockers").isEmpty())
                .andReturn().getResponse().getContentAsString();
        putFact("/trips/1/range", new UpdateTripRangeRequest(shiftedFirst, shiftedLast, null, null, null,
                JsonPath.read(impact, "$.confirmation")));
        assertMuseumCalendar(edited, "2027-06-25");

        var board = mockMvc.perform(get("/trips/1/attractions").header("x-api-version", "1"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(mapper.readTree(board).at("/0/workingHours")).isEqualTo(mapper.valueToTree(edited));
    }

    private void assertMuseumCalendar(WorkingHoursDTO expected, String entryDate) throws Exception {
        entityManager.flush();
        entityManager.clear();
        var response = saved().andExpect(jsonPath("$.days[0].entries[0].timing.start").value(entryDate + "T10:00+02:00"))
                .andReturn().getResponse().getContentAsString();
        assertThat(mapper.readTree(response).at("/days/0/entries/0/workingHours")).isEqualTo(mapper.valueToTree(expected));
    }

    @Test
    void restoringWorkingHoursWhileTheItineraryIsClosedStillLeavesASourceNotice() throws Exception {
        seedTrip(TODAY, TODAY, 1);
        var workingHours = "/trips/1/attractions/1/working-hours";
        putFact(workingHours, WorkingHoursFixtures.dailyRequest("09:00", "17:00"));
        var market = schedule(1L, TODAY, "09:00");
        saved().andExpect(jsonPath("$.changeNotices").isEmpty());

        putFact(workingHours, WorkingHoursFixtures.dailyRequest("10:00", "18:00"));
        entityManager.flush();
        entityManager.clear();
        putFact(workingHours, WorkingHoursFixtures.dailyRequest("09:00", "17:00"));

        saved().andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].entryId").value(market))
                .andExpect(jsonPath("$.changeNotices[0].sourceBaseline").value("WHEN_SCHEDULED"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].field").value("WORKING_HOURS"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").value("09:00-17:00"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").value("09:00-17:00"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].restored").value(true));
    }

    @Test
    void showsTheOriginalWordingOfIndependentHistoricalBaselinesUntilTheNextCheck() throws Exception {
        seedTrip(TODAY, TODAY, 2);
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(90, 90));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(30, 30));
        var host = schedule(1L, TODAY, "09:00");
        join(host, new JoinItineraryAttractionRequest(2L, null, null, null)).andExpect(status().isNoContent());
        checkItinerary();
        entityManager.createNativeQuery("""
                UPDATE itinerary_entry SET watched_source_baseline = jsonb_set(
                    jsonb_set(watched_source_baseline, '{values,WORKING_HOURS}', 'null'),
                    '{labels,WORKING_HOURS}', to_jsonb(CAST(:historicalHours AS text)))
                WHERE id = :host
                """).setParameter("host", host)
                .setParameter("historicalHours", "By appointment except Mondays").executeUpdate();
        entityManager.createNativeQuery("""
                UPDATE itinerary_grouped_attraction SET watched_source_baseline = jsonb_set(
                    jsonb_set(watched_source_baseline, '{values,VISIT_DURATION}', 'null'),
                    '{labels,VISIT_DURATION}', to_jsonb(CAST(:historicalDuration AS text)))
                WHERE host_entry_id = :host AND attraction_id = 2
                """).setParameter("host", host)
                .setParameter("historicalDuration", "Allow time for a guided visit").executeUpdate();

        putFact("/trips/1/attractions/1/working-hours", WorkingHoursFixtures.dailyRequest("10:00", "18:00"));
        putFact("/trips/1/attractions/2/visit-time", visitDurationRequest(45, 60));

        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").value("By appointment except Mondays"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").value("10:00-18:00"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].baseline")
                        .value("Allow time for a guided visit"))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].currentVisitDuration",
                        equalTo(Map.of("minMinutes", 45, "maxMinutes", 60))));

        putFact("/trips/1/attractions/1/working-hours", new UpdateTripAttractionWorkingHoursRequest(null));
        putFact("/trips/1/attractions/2/visit-time", new UpdateTripAttractionVisitTimeRequest(null));
        saved().andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].restored").value(false))
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].currentVisitDuration")
                        .doesNotHaveJsonPath())
                .andExpect(jsonPath("$.changeNotices[0].groupedSourceChanges[0].sourceChanges[0].restored").value(false))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T11:00+02:00"));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void equivalentCalendarAndDurationSavesLeaveTheCheckAndRestoredNoticeUnchanged() throws Exception {
        var june24 = LocalDate.parse("2027-06-24");
        seedTrip(june24, june24, 1);
        var hoursPath = "/trips/1/attractions/1/working-hours";
        var durationPath = "/trips/1/attractions/1/visit-time";
        var hours = WorkingHoursFixtures.nightMuseum();
        var tuesday = hours.week().get(TUESDAY);
        var original = new WorkingHoursDTO(hours.week(), hours.season(), Map.of("2027-07-02", tuesday));
        putFact(hoursPath, new UpdateTripAttractionWorkingHoursRequest(original));
        putFact(durationPath, visitDurationRequest(90, 90));
        schedule(1L, june24, "09:00");
        checkItinerary();
        var checked = saved().andReturn().getResponse().getContentAsString();

        var morning = tuesday.periods().getFirst();
        var afternoon = tuesday.periods().getLast();
        var reordered = new WorkingDayDTO(null, List.of(afternoon, morning, afternoon, morning));
        var week = new EnumMap<>(hours.week());
        week.put(TUESDAY, reordered);
        var season = hours.season();
        var monday = season.weekdays().get(MONDAY).periods().getFirst();
        var repeatedSeason = new WorkingHoursSeasonDTO(season.coveredFrom(), season.coveredThrough(),
                season.effectiveFrom(), Map.of(MONDAY, new WorkingDayDTO(null, List.of(monday, monday))));
        var equivalent = new UpdateTripAttractionWorkingHoursRequest(
                new WorkingHoursDTO(week, repeatedSeason, Map.of("2027-07-02", reordered)));
        putFact(hoursPath, equivalent);
        putFact(durationPath, visitDurationRequest(90, 90));
        saved().andExpect(content().json(checked, JsonCompareMode.STRICT));

        putFact(durationPath, visitDurationRequest(120, 120));
        putFact(durationPath, visitDurationRequest(90, 90));
        var restored = saved()
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-06-24T10:30+02:00"))
                .andReturn().getResponse().getContentAsString();
        var ninetyMinutes = new VisitDurationDTO(90, 90);
        assertSourceChanges(new SourceChange(VISIT_DURATION, null, null, ninetyMinutes, ninetyMinutes, true));

        putFact(hoursPath, equivalent);
        putFact(durationPath, visitDurationRequest(90, 90));
        saved().andExpect(content().json(restored, JsonCompareMode.STRICT));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @Test
    void aRestoredDurationNoticeFollowsItsAttractionIntoAndOutOfAGroup() throws Exception {
        seedTrip(TODAY, TOMORROW, 2);
        var duration = "/trips/1/attractions/2/visit-time";
        putFact(duration, visitDurationRequest(90, 90));
        var host = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "11:00");
        checkItinerary();

        putFact(duration, visitDurationRequest(120, 120));
        putFact(duration, visitDurationRequest(90, 90));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("Use the south gate"));
        var gardenChanges = "$.changeNotices[?(@.subject == 'Garden')]";
        var durationChange = ".sourceChanges[?(@.field == 'VISIT_DURATION')]";
        saved().andExpect(jsonPath(gardenChanges + ".entryId", contains(garden.intValue())))
                .andExpect(jsonPath(gardenChanges + durationChange + ".restored", contains(true)));

        join(host, new JoinItineraryAttractionRequest(2L, garden, null, null)).andExpect(status().isNoContent());
        var member = "$.changeNotices[?(@.entryId == " + host + ")].groupedSourceChanges[?(@.attractionId == 2)]";
        saved().andExpect(jsonPath(member + ".sourceBaseline", contains("AT_LAST_CHECK")))
                .andExpect(jsonPath(member + durationChange + ".restored", contains(true)));

        extract(host, 2L, new ExtractGroupedAttractionRequest(TOMORROW, null, "14:00", null))
                .andExpect(status().isNoContent());
        saved().andExpect(jsonPath(gardenChanges + ".date", contains(TOMORROW.toString())))
                .andExpect(jsonPath(gardenChanges + ".sourceBaseline", contains("AT_LAST_CHECK")))
                .andExpect(jsonPath(gardenChanges + durationChange + ".restored", contains(true)));
        checkItinerary();
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("distinctRecordedCalendars")
    void distinctCalendarRulesChangeTheRecordedFact(String scenario, WorkingHoursDTO original,
                                                    WorkingHoursDTO edited, String explanation) throws Exception {
        seedTrip(TODAY, TOMORROW, 1);
        var path = "/trips/1/attractions/1/working-hours";
        putFact(path, new UpdateTripAttractionWorkingHoursRequest(original));
        schedule(1L, TODAY, "09:00");
        checkItinerary();

        putFact(path, new UpdateTripAttractionWorkingHoursRequest(edited));
        var response = saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andReturn().getResponse().getContentAsString();
        assertThat(mapper.readValue(response, GetItineraryResponse.class).changeNotices().getFirst().sourceChanges())
                .singleElement().satisfies(change -> {
                    assertThat(change.field()).isEqualTo(WORKING_HOURS);
                    assertThat(change.restored()).isFalse();
                    assertThat(change.current()).contains(explanation).isNotEqualTo(change.baseline());
                });
    }

    private static Stream<Arguments> distinctRecordedCalendars() {
        var daily = WorkingHoursFixtures.dailyRequest("09:00", "17:00").workingHours();
        var week = new EnumMap<>(daily.week());
        var regularMonday = new OpeningPeriodDTO("09:00", "17:00", null, "16:00");
        week.put(MONDAY, new WorkingDayDTO(null, List.of(regularMonday)));
        var changedDays = Map.of(TUESDAY, new WorkingDayDTO("CLOSED", null));
        var season = new WorkingHoursSeasonDTO("2027-03-29", "2027-04-04", "2027-03-30", changedDays);
        var original = new WorkingHoursDTO(week, season, Map.of());
        var earlierCutoff = new OpeningPeriodDTO("09:00", "17:00", null, "15:00");
        return Stream.of(
                Arguments.of("split touching openings", original, withMonday(original,
                                new OpeningPeriodDTO("09:00", "12:00", null, null),
                                new OpeningPeriodDTO("12:00", "17:00", null, "16:00")),
                        "Mon 09:00-12:00, 12:00-17:00 (last admission 16:00)"),
                Arguments.of("changed cutoff", original, withMonday(original, earlierCutoff),
                        "Mon 09:00-17:00 (last admission 15:00)"),
                Arguments.of("overlapping openings with different cutoffs", original,
                        withMonday(original, regularMonday, earlierCutoff),
                        "Mon 09:00-17:00 (last admission 15:00), 09:00-17:00 (last admission 16:00)"),
                Arguments.of("widened confirmed range", original, new WorkingHoursDTO(week,
                                new WorkingHoursSeasonDTO("2027-03-29", "2027-04-05", "2027-03-30", changedDays), Map.of()),
                        "confirmed 2027-03-29 to 2027-04-05"),
                Arguments.of("exception equal to the usual day", original,
                        new WorkingHoursDTO(week, season, Map.of("2027-03-29", week.get(MONDAY))),
                        "2027-03-29 09:00-17:00 (last admission 16:00)"));
    }

    private static WorkingHoursDTO withMonday(WorkingHoursDTO original, OpeningPeriodDTO... periods) {
        var week = new EnumMap<>(original.week());
        week.put(MONDAY, new WorkingDayDTO(null, List.of(periods)));
        return new WorkingHoursDTO(week, original.season(), original.exceptions());
    }

    @Test
    void aCheckCanOnlyAcknowledgeTheSourcesThatWereDisplayedForIt() throws Exception {
        seedTrip(TODAY, TOMORROW, 1);
        var workingHours = "/trips/1/attractions/1/working-hours";
        putFact(workingHours, WorkingHoursFixtures.dailyRequest("09:00", "17:00"));
        var market = schedule(1L, TODAY, "09:00");
        var firstDisplay = readCheckRequest();

        putFact(workingHours, WorkingHoursFixtures.dailyRequest("10:00", "18:00"));
        submitCheck(firstDisplay).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ITINERARY_CHECK_STALE"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "The itinerary or its attraction sources changed. Refresh and review the itinerary before checking again."));
        saved().andExpect(jsonPath("$.checkState").value("NOT_YET_CHECKED"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").value("09:00-17:00"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").value("10:00-18:00"));

        var confirmedDisplay = readCheckRequest();
        submitCheck(confirmedDisplay).andExpect(status().isNoContent());
        var checked = saved().andExpect(jsonPath("$.changeNotices").isEmpty())
                .andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andReturn().getResponse().getContentAsString();
        String checkedAt = JsonPath.read(checked, "$.lastCheckedAt");

        putFact(workingHours, WorkingHoursFixtures.dailyRequest("11:00", "19:00"));
        move(market, TOMORROW, null).andExpect(status().isNoContent());
        var reopened = saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.lastCheckedAt").value(checkedAt))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_MOVED")))
                .andExpect(jsonPath("$.changeNotices[0].sourceBaseline").value("AT_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").value("10:00-18:00"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").value("11:00-19:00"))
                .andReturn().getResponse().getContentAsString();

        submitCheck(confirmedDisplay).andExpect(status().isConflict());
        saved().andExpect(content().json(reopened, JsonCompareMode.STRICT));
    }

    @Test
    void catalogueEditsGroupAllWatchedFieldsWithoutRetimingTheEntry() throws Exception {
        seedTrip(TODAY, TODAY, 2);
        var market = schedule(1L, TODAY, "09:00");

        putFact("/attractions/1/location", new UpdateAttractionLocationRequest("Market Street", new LocationDTO(41.5, 12.5)));
        putFact("/attractions/1/destination", new UpdateAttractionDestinationRequest(true, 2, null));
        putFact("/attractions/1/detail", new UpdateAttractionDetailRequest("Market", null));
        putFact("/attractions/1/category", new UpdateAttractionCategoryRequest(AttractionCategoryDTO.PARK));
        putFact("/attractions/1/type", new UpdateAttractionTypeRequest(AttractionTypeDTO.POTENTIAL_CHANGE));
        putFact("/attractions/1/tip", new UpdateAttractionTipRequest("Use the courtyard"));
        putFact("/attractions/1/visitPeriod", new UpdateAttractionVisitPeriodRequest(
                new DateSpanDTO(LocalDate.parse("2026-05-01"), LocalDate.parse("2026-09-01"))));
        putFact("/attractions/1/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:30+02:00"));
        assertSourceChanges(
                new SourceChange(ADDRESS, "Planning address", "Market Street", false),
                new SourceChange(LOCATION, null, "41.5, 12.5", false),
                new SourceChange(GEOGRAPHY, "Keyset city 1, Keyset region 1, Keyset country 1", "Keyset country 2 (countrywide)", false),
                new SourceChange(MAIN_ATTRACTION, "Park", null, false),
                new SourceChange(CATEGORY, "HISTORIC_SITE", "PARK", false),
                new SourceChange(TYPE, "STABLE", "POTENTIAL_CHANGE", false),
                new SourceChange(CATALOGUE_TIP, "Catalogue tip", "Use the courtyard", false),
                new SourceChange(OPTIMAL_VISIT_PERIOD, "2026-04-01/2026-10-01", "2026-05-01/2026-09-01", false),
                new SourceChange(PERMANENT_CLOSURE, "NOT_PERMANENTLY_CLOSED", "PERMANENTLY_CLOSED", false));
    }

    @Test
    void closingAndReopeningAnAttractionWarnsWithoutRemovingItsEntry() throws Exception {
        seedTrip(TODAY, TOMORROW, 1);
        var market = schedule(1L, TODAY, "09:00");
        checkItinerary();

        var closure = "/attractions/1/permanently-closed";
        putFact(closure, new UpdateAttractionPermanentlyClosedRequest(true));

        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.days[0].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("PERMANENTLY_CLOSED")));

        var newStart = new UpdateItineraryEntryStartRequest("10:00");
        mockMvc.perform(put(ITINERARY + "/entries/{entryId}/start", market).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(newStart)))
                .andExpect(status().isNoContent());
        move(market, TOMORROW, null).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].timing.start").value("2027-03-30T10:00+02:00"))
                .andExpect(jsonPath("$.days[1].entries[0].warnings", contains("PERMANENTLY_CLOSED")));
        checkItinerary();

        putFact(closure, new UpdateAttractionPermanentlyClosedRequest(false));

        saved().andExpect(jsonPath("$.days[1].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[1].entries[0].warnings").isEmpty())
                .andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"));
        assertSourceChanges(new SourceChange(PERMANENT_CLOSURE, "PERMANENTLY_CLOSED", "NOT_PERMANENTLY_CLOSED", false));
    }

    @Test
    void removingAClosedAttractionsEntryFromAPastTripDoesNotMakeItEligibleForScheduling() throws Exception {
        var past = LocalDate.parse("2020-02-03");
        seedTrip(past, past, 1);
        var market = schedule(1L, past, "09:00");
        var closure = "/attractions/1/permanently-closed";
        putFact(closure, new UpdateAttractionPermanentlyClosedRequest(true));

        remove(market).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions").isEmpty());

        var request = new ScheduleAttractionRequest(1L, past, "09:00", "Europe/Belgrade", null);
        mockMvc.perform(post(ITINERARY + "/attractions").header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.errorMessage").value(
                        "Only attractions on the Top Attractions or Secondary Spots board that are not permanently closed can be added."));

        putFact(closure, new UpdateAttractionPermanentlyClosedRequest(false));
        saved().andExpect(jsonPath("$.days[0].entries").isEmpty())
                .andExpect(jsonPath("$.unscheduledAttractions[*].attractionId", contains(1)));
    }

    @Test
    void aCheckAcceptsOutstandingWarningsWithoutResolvingThem() throws Exception {
        seedTrip(TODAY, TODAY, 1);
        var visitTime = "/trips/1/attractions/1/visit-time";
        putFact(visitTime, visitDurationRequest(120, 180));
        var market = schedule(1L, TODAY, "09:00");
        var plannedLength = new UpdateItineraryEntryPlannedLengthRequest(BigDecimal.valueOf(150));
        mockMvc.perform(put(ITINERARY + "/entries/{entryId}/planned-length", market).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(plannedLength)))
                .andExpect(status().isNoContent());
        checkItinerary();

        putFact(visitTime, visitDurationRequest(180, 240));
        putFact("/attractions/1/permanently-closed", new UpdateAttractionPermanentlyClosedRequest(true));
        putFact("/trips/1/attractions/1/note", new UpdateTripAttractionNoteRequest("Use the side gate"));

        var displayed = saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T11:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].tripNote").value("Use the side gate"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings",
                        contains("PERMANENTLY_CLOSED", "PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")))
                .andReturn().getResponse().getContentAsString();

        submitCheck(new CheckItineraryRequest(JsonPath.read(displayed, "$.checkContext")))
                .andExpect(status().isNoContent());
        var checked = saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].warnings",
                        contains("PERMANENTLY_CLOSED", "PLANNED_LENGTH_OUTSIDE_SOURCE_RANGE")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T11:30+02:00"))
                .andReturn().getResponse().getContentAsString();
        saved().andExpect(content().json(checked, JsonCompareMode.STRICT));

        putFact(visitTime, visitDurationRequest(150, 180));
        saved().andExpect(jsonPath("$.checkState").value("CHANGED_SINCE_LAST_CHECK"))
                .andExpect(jsonPath("$.lastCheckedAt").value(JsonPath.read(checked, "$.lastCheckedAt").toString()))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("PERMANENTLY_CLOSED")));
        assertSourceChanges(new SourceChange(VISIT_DURATION, null, null,
                new VisitDurationDTO(180, 240), new VisitDurationDTO(150, 180), false));
    }

    @Test
    void removingTheEstimateKeepsTheSavedLengthWithAWarning() throws Exception {
        seedTrip(TODAY, TODAY, 1);
        var market = schedule(1L, TODAY, "09:00");

        putFact("/trips/1/attractions/1/visit-time", new UpdateTripAttractionVisitTimeRequest(null));

        saved().andExpect(jsonPath("$.days[0].entries[0].entryId").value(market))
                .andExpect(jsonPath("$.days[0].entries[0].timing.start").value("2027-03-29T09:00+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].warnings", contains("UNUSABLE_SOURCE_DURATION")));
    }

    @Test
    void unwatchedCatalogueEditsAndUnscheduledChangesDoNotInvalidateTheDisplayedContext() throws Exception {
        seedTrip(TODAY, TODAY, 2);
        putFact("/attractions/1/detail", new UpdateAttractionDetailRequest("Market", null));
        schedule(1L, TODAY, "09:00");
        var displayed = readCheckRequest();

        putFact("/attractions/1/detail", new UpdateAttractionDetailRequest("Market Hall", null));
        putFact("/attractions/1/traditional", new UpdateAttractionTraditionalRequest(false));
        putFact("/attractions/1/informationProvider", new UpdateAttractionInformationProviderRequest(
                "Planning provider 2", LocalDate.parse("2026-11-01")));
        putFact("/attractions/1/visit", new UpdateAttractionVisitRequest(false));
        putFact("/trips/1/attractions/2/note", new UpdateTripAttractionNoteRequest("An unscheduled attraction"));
        putFact("/trips/1/attractions/1/working-hours", WorkingHoursFixtures.dailyRequest("09:00", "17:00"));

        submitCheck(displayed).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.checkState").value("MANUALLY_CHECKED"))
                .andExpect(jsonPath("$.changeNotices").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[0].name").value("Market Hall"))
                .andExpect(jsonPath("$.days[0].entries[0].mustVisit").value(true));
        mockMvc.perform(get("/attractions/1").header("x-api-version", "1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.isTraditional").value(false))
                .andExpect(jsonPath("$.infoFrom").value("Planning provider 2"))
                .andExpect(jsonPath("$.mustVisit").value(false));
    }

    @Test
    void removingAnEntryKeepsRemovalContextAndReschedulingStartsAFreshBaseline() throws Exception {
        seedTrip(TODAY, TODAY, 1);
        var market = schedule(1L, TODAY, "09:00");
        checkItinerary();
        putFact("/trips/1/attractions/1/note", new UpdateTripAttractionNoteRequest("Side gate"));
        assertSourceChanges(new SourceChange(TRIP_NOTE, "Trip note", "Side gate", false));

        remove(market).andExpect(status().isNoContent());
        saved().andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andExpect(jsonPath("$.changeNotices[0].subject").value("Market"))
                .andExpect(jsonPath("$.changeNotices[0].reasons", contains("ENTRY_REMOVED")))
                .andExpect(jsonPath("$.changeNotices[0].entryId").doesNotExist())
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges").doesNotExist());

        var newMarket = schedule(1L, TODAY, "09:00");
        assertThat(newMarket).isNotEqualTo(market);
        putFact("/trips/1/attractions/1/note", new UpdateTripAttractionNoteRequest("Main gate"));
        saved().andExpect(jsonPath("$.changeNotices[0].entryId").value(newMarket))
                .andExpect(jsonPath("$.changeNotices[0].sourceBaseline").value("WHEN_SCHEDULED"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].baseline").value("Side gate"))
                .andExpect(jsonPath("$.changeNotices[0].sourceChanges[0].current").value("Main gate"));
    }

    @Test
    void updatingAttractionHoursDurationAndNoteDoesNotRescheduleVisitsOrAffectOtherTrips() throws Exception {
        seedTrip();
        entityManager.createNativeQuery("""
                UPDATE trip SET trip_start_date = :date, trip_end_date = :date WHERE id = 2;
                INSERT INTO itinerary(trip_id) VALUES (2);
                INSERT INTO itinerary_day(trip_id, date) VALUES (2, :date);
                INSERT INTO trip_attraction(id, trip_id, attraction_id, created_on, status, attraction_group,
                    board_position, must_visit, working_hours_calendar, visit_duration_min_minutes, visit_duration_max_minutes, note)
                VALUES (6, 2, 1, CURRENT_TIMESTAMP, 'PLANNED', 'SECONDARY', 1, false,
                    CAST(:calendar AS JSONB), 30, 30, 'Evening market');
                """).setParameter("date", TODAY)
                .setParameter("calendar", WorkingHoursFixtures.json(WorkingHoursFixtures.daily("14:00", "20:00"))).executeUpdate();
        var market = schedule(1L, TODAY, "09:00");
        var garden = schedule(2L, TODAY, "13:00");

        putFact("/trips/1/attractions/1/working-hours", WorkingHoursFixtures.dailyRequest("10:00", "16:00"));
        putFact("/trips/1/attractions/1/visit-time", visitDurationRequest(120, 120));
        putFact("/trips/1/attractions/1/note", new UpdateTripAttractionNoteRequest("Try the bakery"));
        putFact("/attractions/1/tip", new UpdateAttractionTipRequest("Enter from the square"));

        saved().andExpect(jsonPath("$.days[0].entries[*].entryId", contains(market.intValue(), garden.intValue())))
                .andExpect(jsonPath("$.days[1].entries").isEmpty())
                .andExpect(jsonPath("$.days[0].entries[*].timing.start",
                        contains("2027-03-29T09:00+02:00", "2027-03-29T13:00+02:00")))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:30+02:00"))
                .andExpect(jsonPath("$.days[0].entries[0].workingHours.week.MONDAY.periods[0]",
                        equalTo(Map.of("opens", "10:00", "closes", "16:00"))))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.minMinutes").value(120))
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.maxMinutes").value(120))
                .andExpect(jsonPath("$.days[0].entries[0].tripNote").value("Try the bakery"));
        assertSourceChanges(new SourceChange(WORKING_HOURS, "09:00-17:00", "10:00-16:00", false),
                new SourceChange(VISIT_DURATION, null, null, new VisitDurationDTO(90, 90), new VisitDurationDTO(120, 120), false),
                new SourceChange(TRIP_NOTE, "Trip note", "Try the bakery", false),
                new SourceChange(CATALOGUE_TIP, "Catalogue tip", "Enter from the square", false));
        putFact("/trips/1/attractions/1/working-hours", new UpdateTripAttractionWorkingHoursRequest(null));
        saved().andExpect(jsonPath("$.days[0].entries[0].workingHours").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.days[0].entries[0].visitDuration.minMinutes").value(120))
                .andExpect(jsonPath("$.days[0].entries[0].tripNote").value("Try the bakery"))
                .andExpect(jsonPath("$.days[0].entries[0].timing.end").value("2027-03-29T10:30+02:00"));
        mockMvc.perform(get("/trips/2/itinerary").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unscheduledAttractions[0].attractionId").value(1))
                .andExpect(jsonPath("$.unscheduledAttractions[0].workingHours.week.MONDAY.periods[0]",
                        equalTo(Map.of("opens", "14:00", "closes", "20:00"))))
                .andExpect(jsonPath("$.unscheduledAttractions[0].visitDuration.minMinutes").value(30))
                .andExpect(jsonPath("$.unscheduledAttractions[0].visitDuration.maxMinutes").value(30))
                .andExpect(jsonPath("$.unscheduledAttractions[0].tripNote").value("Evening market"))
                .andExpect(jsonPath("$.changeNotices").isEmpty());
        mockMvc.perform(get("/attractions/1").header("x-api-version", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tip").value("Enter from the square"));
    }

    private void assertSourceChanges(SourceChange... expected) throws Exception {
        var response = saved().andExpect(jsonPath("$.changeNotices.length()").value(1))
                .andReturn().getResponse().getContentAsString();
        var notice = mapper.readValue(response, GetItineraryResponse.class).changeNotices().getFirst();
        assertThat(notice.sourceChanges()).containsExactly(expected);
    }

    private void putFact(String path, Object request) throws Exception {
        mockMvc.perform(put(path).header("x-api-version", "1")
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)))
                .andExpect(status().isNoContent());
    }

    private static UpdateTripAttractionVisitTimeRequest visitDurationRequest(int minMinutes, int maxMinutes) {
        return new UpdateTripAttractionVisitTimeRequest(new VisitDurationDTO(minMinutes, maxMinutes));
    }

    private ResultActions moveOnBoard(MoveAttractionOnBoardRequest move) throws Exception {
        return mockMvc.perform(put("/trips/1/board/attractions/1").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(move)));
    }

    private ResultActions putTransfer(long from, long to, UpdateItineraryTransferRequest request) throws Exception {
        return mockMvc.perform(put(ITINERARY + "/transfers/{fromEntryId}/{toEntryId}", from, to)
                .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(request)));
    }

    private static UpdateItineraryTransferRequest walking(int minutes) {
        return new UpdateItineraryTransferRequest(TransferMode.WALKING, BigDecimal.valueOf(minutes), null);
    }

    private ResultActions remove(long entryId) throws Exception {
        return mockMvc.perform(delete(ITINERARY + "/entries/{entryId}", entryId).header("x-api-version", "1"));
    }

    private void checkItinerary() throws Exception {
        submitCheck(readCheckRequest()).andExpect(status().isNoContent());
    }

    private CheckItineraryRequest readCheckRequest() throws Exception {
        return new CheckItineraryRequest(JsonPath.read(saved().andReturn().getResponse().getContentAsString(), "$.checkContext"));
    }

    private ResultActions submitCheck(CheckItineraryRequest request) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/check").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private void lock(long entryId) throws Exception {
        mockMvc.perform(put(ITINERARY + "/entries/{entryId}/fixed-start", entryId)
                .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(new UpdateItineraryEntryFixedStartRequest(true))))
                .andExpect(status().isNoContent());
    }

    private ResultActions move(long entryId, LocalDate date, Long beforeEntryId) throws Exception {
        return move(entryId, new MoveItineraryEntryRequest(date, beforeEntryId, null));
    }

    private ResultActions moveDay(LocalDate source, MoveItineraryDayRequest request) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/days/{date}/move", source).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private ResultActions removeDayContents(LocalDate date, RemoveItineraryDayContentsRequest request) throws Exception {
        return removeDayContents(date, request, HttpHeaders.EMPTY);
    }

    private ResultActions removeDayContents(LocalDate date, RemoveItineraryDayContentsRequest request, HttpHeaders headers) throws Exception {
        return mockMvc.perform(delete(ITINERARY + "/days/{date}/contents", date).header("x-api-version", "1")
                .headers(headers).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(request)));
    }

    private ResultActions move(long entryId, MoveItineraryEntryRequest request) throws Exception {
        return mockMvc.perform(put(ITINERARY + "/entries/{entryId}/position", entryId)
                .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(request)));
    }

    private ResultActions saved() throws Exception {
        entityManager.flush();
        entityManager.clear();
        return mockMvc.perform(get(ITINERARY).header("x-api-version", "1")).andExpect(status().isOk());
    }

    private Long schedule(long attractionId, LocalDate date, String clock) throws Exception {
        postSchedule(new ScheduleAttractionRequest(attractionId, date, clock, "Europe/Belgrade", null))
                .andExpect(status().isNoContent());
        return mapper.readValue(saved().andReturn().getResponse().getContentAsString(), GetItineraryResponse.class)
                .days().stream().flatMap(day -> day.entries().stream())
                .filter(entry -> entry instanceof GetItineraryResponse.AttractionEntry attraction
                        && attraction.attractionId() == attractionId)
                .findFirst().orElseThrow().entryId();
    }

    private ResultActions postSchedule(ScheduleAttractionRequest request) throws Exception {
        return postSchedule(request, HttpHeaders.EMPTY);
    }

    private ResultActions postSchedule(ScheduleAttractionRequest request, HttpHeaders headers) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/attractions").header("x-api-version", "1")
                .headers(headers).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private ResultActions addItem(AddItineraryItemRequest request) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/items").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private long addMealOnEmptyDay(LocalDate date, String clock, String name, int minutes) throws Exception {
        addItem(new AddItineraryItemRequest(date, null, clock, "Europe/Belgrade", ItineraryItemKind.MEAL,
                new ItineraryItemFields(name, BigDecimal.valueOf(minutes), false, null), null)).andExpect(status().isNoContent());
        return mapper.readValue(saved().andReturn().getResponse().getContentAsString(), GetItineraryResponse.class)
                .days().stream().filter(day -> day.date().equals(date)).findFirst().orElseThrow().entries().getFirst().entryId();
    }

    private ResultActions addStay(Object request) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/stays").header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private ResultActions editStay(long stayId, UpdateItineraryStayRequest request, HttpHeaders headers) throws Exception {
        return mockMvc.perform(put(ITINERARY + "/stays/{stayId}", stayId).header("x-api-version", "1").headers(headers)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private static HttpHeaders zoneReviewHeader(String approval) {
        var headers = new HttpHeaders();
        headers.set("x-itinerary-zone-review", approval);
        return headers;
    }

    private ResultActions join(long hostEntryId, JoinItineraryAttractionRequest request) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/entries/{hostEntryId}/grouped-attractions", hostEntryId)
                .header("x-api-version", "1").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(request)));
    }

    private ResultActions regroup(long hostEntryId, long attractionId, long destinationEntryId) throws Exception {
        return mockMvc.perform(post(ITINERARY + "/entries/{host}/grouped-attractions/{attraction}/move-to-entry/{destination}",
                hostEntryId, attractionId, destinationEntryId).header("x-api-version", "1"));
    }

    private ResultActions setContribution(long hostEntryId, long attractionId, BigDecimal minutes) throws Exception {
        return mockMvc.perform(put(ITINERARY + "/entries/{host}/grouped-attractions/{attraction}/duration-contribution",
                        hostEntryId, attractionId).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(new UpdateGroupedAttractionContributionRequest(minutes))));
    }

    private ResultActions extract(long hostEntryId, long attractionId, ExtractGroupedAttractionRequest request)
            throws Exception {
        return mockMvc.perform(post(ITINERARY + "/entries/{host}/grouped-attractions/{attraction}/extract",
                        hostEntryId, attractionId).header("x-api-version", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request)));
    }

    private void seedTrip() {
        seedTrip(TODAY, TOMORROW);
    }

    private void seedTrip(LocalDate first, LocalDate last) {
        seedTrip(first, last, 5);
    }

    private void seedTrip(LocalDate first, LocalDate last, int attractionCount) {
        KeysetTestFixtures.clear(entityManager);
        KeysetTestFixtures.populateTripBoardWithDistinctRelationships(entityManager, attractionCount);
        entityManager.createNativeQuery("""
                UPDATE trip SET trip_start_date = :first, trip_end_date = :last WHERE id = 1;
                UPDATE attraction SET name = names.label
                FROM (VALUES (1, 'Market'), (2, 'Garden'), (3, 'Park'), (4, 'Gallery'), (5, 'Lookout')) AS names(id, label)
                WHERE attraction.id = names.id;
                INSERT INTO itinerary(trip_id) VALUES (1);
                INSERT INTO itinerary_day(trip_id, date)
                SELECT 1, CAST(:first AS date) + day_offset
                FROM generate_series(0, CAST(:last AS date) - CAST(:first AS date)) AS days(day_offset);
                """).setParameter("first", first).setParameter("last", last).executeUpdate();
    }
}
