package com.triptrove.manager.domain.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import static com.triptrove.manager.domain.model.TripAttractionGroup.PRIMARY;
import static com.triptrove.manager.domain.model.TripAttractionGroup.SECONDARY;

@Getter
@Setter
@Entity
@Table(name = "trip_attraction",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uk_trip_attraction",
                        columnNames = {"trip_id", "attraction_id"}
                )
        }
)
@EntityListeners(AuditingEntityListener.class)
public class TripAttraction {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @CreatedDate
    @Column(name = "created_on", updatable = false, nullable = false)
    private LocalDateTime createdOn;

    @LastModifiedDate
    @Column(name = "updated_on")
    private LocalDateTime updatedOn;

    @ManyToOne(optional = false)
    @JoinColumn(name = "attraction_id", nullable = false)
    private Attraction attraction;

    @ManyToOne(optional = false)
    @JoinColumn(name = "trip_id", nullable = false)
    private Trip trip;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private TripAttractionStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "rating")
    private Rating rating;

    @Column(name = "note", length = 512)
    private String note;

    @Column(name = "review_note", length = 512)
    private String reviewNote;

    @Enumerated(EnumType.STRING)
    @Column(name = "attraction_group", nullable = false)
    private TripAttractionGroup attractionGroup;

    @Column(name = "board_position", nullable = false, columnDefinition = "NUMERIC")
    private BigDecimal boardPosition;

    @Column(name = "must_visit")
    private boolean mustVisit;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "working_hours_calendar")
    private WorkingHours workingHours;

    @Embedded
    private VisitDuration visitDuration;

    @Column(name = "would_visit_again", nullable = false)
    private boolean wouldVisitAgain;

    public void recordVisit(Rating rating, String reviewNote) {
        this.rating = rating;
        this.reviewNote = reviewNote;
        this.status = TripAttractionStatus.VISITED;
    }

    public void clearReview() {
        this.rating = null;
        this.reviewNote = null;
        this.wouldVisitAgain = false;
        this.status = TripAttractionStatus.PLANNED;
    }

    public static boolean isIfPassingBy(TripAttractionGroup group, boolean mustVisit) {
        return group == TripAttractionGroup.SECONDARY && !mustVisit;
    }

    public static boolean isEligibleForScheduling(TripAttractionGroup group, LocalDateTime permanentlyClosedAt) {
        return (group == PRIMARY || group == SECONDARY) && permanentlyClosedAt == null;
    }
}
