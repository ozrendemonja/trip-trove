package com.triptrove.manager.domain.repo;

import com.triptrove.manager.domain.model.ItineraryAlternative;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ItineraryAlternativeRepo extends JpaRepository<ItineraryAlternative, Long> {
}
