package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryStay;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ItineraryStayRepo extends JpaRepository<ItineraryStay, Long> {
    Optional<ItineraryStay> findByIdAndTripId(long stayId, long tripId);
}
