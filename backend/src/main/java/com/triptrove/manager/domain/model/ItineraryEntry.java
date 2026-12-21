package com.triptrove.manager.domain.model;

import jakarta.persistence.*;
import lombok.Getter;
import org.hibernate.annotations.Formula;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;
import java.util.Objects;

@Entity
@Table(name = "itinerary_entry")
public class ItineraryEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Getter
    private Long id;

    @Column(name = "trip_id", nullable = false)
    private Long tripId;

    @Column(name = "attraction_id")
    @Getter
    private Long attractionId;

    @Embedded
    @Getter
    private ItineraryTypedItem typedItem;

    @Column(name = "stay_id", updatable = false)
    @Getter
    private Long stayId;

    @Formula("coalesce(item_name, transport_origin || ' \u2192 ' || transport_destination)")
    private String itemDisplayName;

    @Column(name = "item_changed_since_check", nullable = false)
    private boolean itemChangedSinceCheck;

    @Column(name = "path_position", nullable = false)
    private int position;

    @Column(name = "alternative_id")
    @Getter
    private Long alternativeId;

    @Column(name = "alternative_originator", nullable = false)
    @Getter
    private boolean alternativeOriginator;

    @Embedded
    @Getter
    private ItineraryTiming timing;

    @Embedded
    private ItineraryTransferLink outgoingTransferLink;

    @Transient
    private ItineraryTransfer outgoingTransfer;

    @Column(name = "transfer_changed_since_check", nullable = false)
    private boolean transferChangedSinceCheck;

    @Column(name = "group_changed_since_check", nullable = false)
    private boolean groupChangedSinceCheck;

    @Column(name = "fixed_start", nullable = false)
    @Getter
    private boolean fixedStart;

    @Column(name = "included_in_last_check", nullable = false)
    private boolean includedInLastCheck;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "watched_source_baseline", updatable = false)
    private WatchedSourceSnapshot watchedSourceBaseline;

    @Column(name = "start_changed_since_check", nullable = false)
    private boolean startChangedSinceCheck;

    @Column(name = "planned_length_changed_since_check", nullable = false)
    private boolean plannedLengthChangedSinceCheck;

    @Column(name = "fixed_start_changed_since_check", nullable = false)
    private boolean fixedStartChangedSinceCheck;

    @Column(name = "moved_since_check", nullable = false)
    private boolean movedSinceCheck;

    @Column(name = "following_starts_pushed_since_check", nullable = false)
    @Getter
    private boolean followingStartsPushedSinceCheck;

    protected ItineraryEntry() {
    }

    public ItineraryEntry(Long tripId, Long attractionId, int position, ItineraryTiming timing) {
        this.tripId = tripId;
        this.attractionId = attractionId;
        this.position = position;
        this.timing = timing;
    }

    public static ItineraryEntry forTypedItem(long tripId, ItineraryTypedItem item, int position,
                                               ItineraryTiming timing, boolean fixedStart) {
        if (item == null || timing.plannedMinutes() < 1) {
            throw new IllegalArgumentException("A typed item requires its own data and a positive planned length");
        }
        var entry = new ItineraryEntry(tripId, null, position, timing);
        entry.typedItem = item;
        entry.fixedStart = fixedStart;
        return entry;
    }

    public static ItineraryEntry fromGroup(long tripId, ItineraryGroupedAttraction member, int position,
                                           ItineraryTiming timing) {
        if (timing.plannedMinutes() != member.contributionMinutes()) {
            throw new IllegalArgumentException("Extraction must keep the grouped duration contribution");
        }
        var entry = new ItineraryEntry(tripId, member.getAttractionId(), position, timing);
        entry.watchedSourceBaseline = member.getWatchedSourceBaseline();
        entry.includedInLastCheck = member.isIncludedInLastCheck();
        return entry;
    }

    public boolean isMeal() {
        return typedItem != null && typedItem.kind() == ItineraryItemKind.MEAL;
    }

    public void linkToNewStay(long stayId) {
        if (id != null || this.stayId != null || typedItem == null || !typedItem.kind().isStayEndpoint()) {
            throw new IllegalStateException("Only a new stay endpoint can be linked to a stay");
        }
        this.stayId = stayId;
    }

    public void changeFixedStart(boolean fixed) {
        if (fixedStart != fixed) {
            fixedStart = fixed;
            fixedStartChangedSinceCheck = true;
        }
    }

    public void changeItemDetails(ItineraryTypedItem replacement) {
        if (typedItem == null || replacement == null || typedItem.kind() != replacement.kind()) {
            throw new IllegalArgumentException("Only a typed entry of the same kind can replace its item details");
        }
        if (!typedItem.equals(replacement)) {
            typedItem = replacement;
            markItemChanged();
        }
    }

    public void markItemChanged() {
        itemChangedSinceCheck = true;
    }

    public ItineraryTransfer getOutgoingTransfer() {
        if (outgoingTransferLink != null && outgoingTransfer == null) {
            throw new IllegalStateException("Transfer steps were not loaded for itinerary entry " + id);
        }
        return outgoingTransfer;
    }

    public void attachOutgoingTransferSteps(List<ItineraryTransferStep> steps) {
        if (outgoingTransferLink == null && !steps.isEmpty()) {
            throw new IllegalStateException("Transfer steps without a destination for itinerary entry " + id);
        }
        outgoingTransfer = outgoingTransferLink == null ? null : outgoingTransferLink.withSteps(steps);
    }

    public void replaceOutgoingTransfer(ItineraryTransfer replacement) {
        if (!Objects.requireNonNull(replacement, "A replacement transfer is required").equals(getOutgoingTransfer())) {
            outgoingTransferLink = new ItineraryTransferLink(
                    replacement.toEntryId(), replacement.note(), replacement.destinationZone());
            outgoingTransfer = replacement;
            markTransferChanged();
        }
    }

    public void clearOutgoingTransfer() {
        if (outgoingTransferLink != null) {
            outgoingTransferLink = null;
            outgoingTransfer = null;
            markTransferChanged();
        }
    }

    public void markTransferChanged() {
        transferChangedSinceCheck = true;
    }

    public void markGroupChanged() {
        groupChangedSinceCheck = true;
    }

    public void moveTo(ItineraryTiming replacement, boolean pushedFollowingStarts) {
        retimeForMove(replacement);
        markMoved();
        followingStartsPushedSinceCheck |= pushedFollowingStarts;
    }

    public void markMoved() {
        movedSinceCheck = true;
    }

    public void retimeForMove(ItineraryTiming replacement) {
        if (replacement.plannedMinutes() != timing.plannedMinutes()) {
            throw new IllegalArgumentException("A move must keep the entry's planned length");
        }
        timing = replacement;
    }

    public void setPathPosition(int position) {
        this.position = position;
    }

    public void startAlternative(long alternativeId) {
        if (this.alternativeId != null || attractionId == null) {
            throw new IllegalStateException("Only a main-path attraction can originate an alternative");
        }
        changePath(alternativeId);
        position = 1;
        alternativeOriginator = true;
    }

    public void changePath(Long alternativeId) {
        if (!Objects.equals(this.alternativeId, alternativeId)) {
            this.alternativeId = alternativeId;
            alternativeOriginator = false;
            movedSinceCheck |= id != null;
        }
    }

    public void changeTiming(ItineraryTiming replacement) {
        if (!timing.zone().equals(replacement.zone())) {
            throw new IllegalArgumentException("An ordinary timing edit must keep the entry's zone");
        }
        changeInheritedTiming(replacement);
    }

    public void changeInheritedTiming(ItineraryTiming replacement) {
        if (!timing.date().equals(replacement.date())) {
            throw new IllegalArgumentException("A timing edit must keep the entry's local date");
        }
        if (typedItem != null && replacement.plannedMinutes() < 1) {
            throw new IllegalArgumentException("A typed item must have a positive planned length");
        }
        if (!timing.zone().equals(replacement.zone()) || !timing.start().equals(replacement.start())) {
            startChangedSinceCheck = true;
        }
        if (!Objects.equals(timing.destinationZone(), replacement.destinationZone())) {
            itemChangedSinceCheck = true;
        }
        if (timing.plannedMinutes() != replacement.plannedMinutes()) {
            plannedLengthChangedSinceCheck = true;
        }
        timing = replacement;
    }
}
