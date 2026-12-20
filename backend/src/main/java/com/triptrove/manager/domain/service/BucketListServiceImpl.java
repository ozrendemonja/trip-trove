package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.model.*;
import com.triptrove.manager.domain.repo.BucketListItemRepo;
import com.triptrove.manager.domain.repo.CityRepo;
import com.triptrove.manager.domain.repo.RegionRepo;
import com.triptrove.manager.domain.repo.TripRepo;
import com.triptrove.manager.infra.ManagerProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.log4j.Log4j2;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;

@RequiredArgsConstructor
@Service
@Log4j2
public class BucketListServiceImpl implements BucketListService {
    private final ManagerProperties managerProperties;
    private final BucketListItemRepo bucketListItemRepo;
    private final CityRepo cityRepo;
    private final RegionRepo regionRepo;
    private final TripRepo tripRepo;

    @Override
    public BucketListItem saveItem(String name, Integer cityId, Integer regionId, String description) {
        log.atInfo().log("Saving bucket list item: name='{}'", name);
        validateCityAndRegionAreMutuallyExclusive(cityId, regionId);

        var city = findCity(cityId);
        var region = findRegion(regionId);

        var item = new BucketListItem();
        item.setName(name);
        item.setCity(city);
        item.setRegion(region);
        item.setDescription(description);

        var savedItem = bucketListItemRepo.save(item);
        log.atInfo().log("Bucket list item saved: id={}, name='{}'", savedItem.getId(), savedItem.getName());
        return savedItem;
    }

    @Override
    public List<BucketListItemDetails> getItems(
            ScrollPosition afterItem, SortDirection sortDirection, BucketListStatusFilter statusFilter) {
        log.atInfo().log("Getting bucket list items: sortDirection={}, statusFilter={}, afterItemId={}, afterUpdatedOn={}, pageSize={}",
                sortDirection,
                statusFilter,
                afterItem == null ? null : afterItem.elementId(),
                afterItem == null ? null : afterItem.updatedOn(),
                managerProperties.pageSize());

        List<BucketListItemDetails> items;
        if (sortDirection == SortDirection.ASCENDING) {
            items = getItemsAfter(afterItem, statusFilter);
        } else {
            items = getItemsBefore(afterItem, statusFilter);
        }

        log.atInfo().log("Found {} bucket list items", items.size());
        return items;
    }

    private List<BucketListItemDetails> getItemsAfter(
            ScrollPosition item, BucketListStatusFilter statusFilter) {
        if (item == null) {
            return bucketListItemRepo.findAllOrderByOldest(
                    statusFilter, Limit.of(managerProperties.pageSize()));
        }
        return bucketListItemRepo.findOldestAfter(
                item, statusFilter, Limit.of(managerProperties.pageSize()));
    }

    private List<BucketListItemDetails> getItemsBefore(
            ScrollPosition item, BucketListStatusFilter statusFilter) {
        if (item == null) {
            return bucketListItemRepo.findAllOrderByNewest(
                    statusFilter, Limit.of(managerProperties.pageSize()));
        }
        return bucketListItemRepo.findNewestBefore(
                item, statusFilter, Limit.of(managerProperties.pageSize()));
    }

    @Override
    public BucketListCountsSummary getCounts() {
        log.atInfo().log("Getting global bucket list counts");
        var counts = bucketListItemRepo.findCountsSummary();
        log.atInfo().log("Found bucket list counts: all={}, todo={}, completed={}",
                counts.all(), counts.todo(), counts.completed());
        return counts;
    }

    @Override
    public BucketListItemDetails getItem(long id) {
        log.atInfo().log("Getting bucket list item: id={}", id);
        var item = bucketListItemRepo.findDetailsById(id)
                .orElseThrow(() -> new BaseApiException("Bucket list item not found", BaseApiException.ErrorCode.RESOURCE_NOT_FOUND, id));
        log.atInfo().log("Bucket list item found: id={}, name='{}'", item.id(), item.name());
        return item;
    }

    @Override
    public void updateItemName(long id, String name) {
        log.atInfo().log("Updating bucket list item name: id={}, name='{}'", id, name);

        var item = findItem(id);
        item.setName(name);
        bucketListItemRepo.save(item);
        log.atInfo().log("Bucket list item name updated: id={}, name='{}'", id, name);
    }

    @Override
    public void updateItemLocation(long id, Integer cityId, Integer regionId) {
        log.atInfo().log("Updating bucket list item location: id={}", id);
        validateCityAndRegionAreMutuallyExclusive(cityId, regionId);

        var city = findCity(cityId);
        var region = findRegion(regionId);

        var item = findItem(id);
        item.setCity(city);
        item.setRegion(region);
        bucketListItemRepo.save(item);
        log.atInfo().log("Bucket list item location updated: id={}", id);
    }

    @Override
    public void updateItemDescription(long id, String description) {
        log.atInfo().log("Updating bucket list item description: id={}", id);

        var item = findItem(id);
        item.setDescription(description);
        bucketListItemRepo.save(item);
        log.atInfo().log("Bucket list item description updated: id={}", id);
    }

    @Override
    public void updateItemCompletion(long id, LocalDate completedOn, Long tripId, Boolean wouldRepeat) {
        log.atInfo().log("Updating bucket list item completion: id={}, completedOn={}, tripId={}, wouldRepeat={}",
                id, completedOn, tripId, wouldRepeat);
        validateTripAndCompletionDateAreProvidedTogether(completedOn, tripId);

        var trip = findTrip(tripId);
        validateCompletionDateIsWithinTrip(completedOn, trip);

        var item = findItem(id);
        item.setCompletedOn(completedOn);
        item.setTrip(trip);
        item.setWouldRepeat(completedOn != null ? wouldRepeat : null);
        bucketListItemRepo.save(item);
        log.atInfo().log("Bucket list item completion updated: id={}", id);
    }

    @Override
    public void deleteItem(long id) {
        log.atInfo().log("Deleting bucket list item: id={}", id);
        var item = findItem(id);
        bucketListItemRepo.delete(item);
        log.atInfo().log("Bucket list item deleted: id={}, name='{}'", item.getId(), item.getName());
    }

    private BucketListItem findItem(long id) {
        return bucketListItemRepo.findById(id)
                .orElseThrow(() -> new BaseApiException("Bucket list item not found", BaseApiException.ErrorCode.RESOURCE_NOT_FOUND, id));
    }

    private void validateCityAndRegionAreMutuallyExclusive(Integer cityId, Integer regionId) {
        if (cityId != null && regionId != null) {
            throw new IllegalArgumentException("Bucket list item cannot have both a city and a region: cityId=%s, regionId=%s"
                    .formatted(cityId, regionId));
        }
    }

    private void validateTripAndCompletionDateAreProvidedTogether(LocalDate completedOn, Long tripId) {
        if ((tripId == null) != (completedOn == null)) {
            throw new IllegalArgumentException("Bucket list item completion must include both completedOn and tripId, or neither: completedOn=%s, tripId=%s"
                    .formatted(completedOn, tripId));
        }
    }

    private void validateCompletionDateIsWithinTrip(LocalDate completedOn, Trip trip) {
        if (trip != null && (completedOn.isBefore(trip.getFrom()) || completedOn.isAfter(trip.getTo()))) {
            throw new BaseApiException(BaseApiException.ErrorCode.BUCKET_LIST_ITEM_COMPLETION_OUTSIDE_TRIP_DATES,
                    completedOn, trip.getId(), trip.getFrom(), trip.getTo());
        }
    }

    private City findCity(Integer cityId) {
        if (cityId == null) {
            return null;
        }
        return cityRepo.findById(cityId)
                .orElseThrow(() -> new BaseApiException("City not found", BaseApiException.ErrorCode.RESOURCE_NOT_FOUND, cityId));
    }

    private Region findRegion(Integer regionId) {
        if (regionId == null) {
            return null;
        }
        return regionRepo.findById(regionId)
                .orElseThrow(() -> new BaseApiException("Region not found", BaseApiException.ErrorCode.RESOURCE_NOT_FOUND, regionId));
    }

    private Trip findTrip(Long tripId) {
        if (tripId == null) {
            return null;
        }
        return tripRepo.findById(tripId)
                .orElseThrow(() -> new BaseApiException("Trip not found", BaseApiException.ErrorCode.RESOURCE_NOT_FOUND, tripId));
    }

}