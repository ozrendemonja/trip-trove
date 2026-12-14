package com.triptrove.manager.domain.model;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDate;

@Entity
@Table(name = "itinerary_day")
@Getter(AccessLevel.PACKAGE)
public class ItineraryDay {
    public static final int NOTE_MAX_LENGTH = 2000;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false)
    private Itinerary itinerary;

    @Column(name = "date", nullable = false)
    @Getter(AccessLevel.PUBLIC)
    private LocalDate date;

    @Column(name = "note", length = NOTE_MAX_LENGTH)
    @Getter(AccessLevel.PUBLIC)
    private String note;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "move_notice")
    private ItineraryMovedDayDetails moveNotice;

    protected ItineraryDay() {
    }

    ItineraryDay(Itinerary itinerary, LocalDate date) {
        this.itinerary = itinerary;
        this.date = date;
    }

    void shiftDate(long days) {
        date = date.plusDays(days);
    }

    public void changeNote(String text) {
        if (text == null || text.length() > NOTE_MAX_LENGTH || text.indexOf('\0') >= 0) {
            throw new IllegalArgumentException("Invalid text for itinerary day note on " + date);
        }
        note = text.isEmpty() ? null : text;
    }

    public void swapNoteWith(ItineraryDay target) {
        var previous = note;
        note = target.note;
        target.note = previous;
    }

    public void recordContentsMoveTo(ItineraryDay target, ItineraryMovedDayDetails sourceMove,
                                     ItineraryMovedDayDetails targetMove) {
        var incoming = sourceMove.continuing(moveNotice, target.date);
        moveNotice = targetMove == null ? null : targetMove.continuing(target.moveNotice, date);
        target.moveNotice = incoming;
    }

    public void clearMoveNotice() {
        moveNotice = null;
    }

    void recordShift(long offset, ItineraryMovedDayDetails shift) {
        moveNotice = shift == null ? null : shift.continuing(moveNotice, date.plusDays(offset));
    }
}
