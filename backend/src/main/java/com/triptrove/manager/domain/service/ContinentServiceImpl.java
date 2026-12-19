package com.triptrove.manager.domain.service;

import com.triptrove.manager.domain.ContinentName;
import com.triptrove.manager.domain.model.BaseApiException;
import com.triptrove.manager.domain.model.Continent;
import com.triptrove.manager.domain.model.SortDirection;
import com.triptrove.manager.domain.repo.ContinentRepo;
import lombok.RequiredArgsConstructor;
import lombok.extern.log4j.Log4j2;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

import static com.triptrove.manager.domain.model.BaseApiException.ErrorCode;

@Service
@Log4j2
@RequiredArgsConstructor
public class ContinentServiceImpl implements ContinentService {
    private final ContinentRepo continentRepo;

    @Override
    public ContinentName saveContinent(ContinentName continentName) {
        String name = continentName.name();
        log.atInfo().log("Processing save continent request for '{}'", name);
        if (continentRepo.findByName(name).isPresent()) {
            throw new BaseApiException("Continent name already exists", ErrorCode.NAME_ALREADY_EXISTS, name);
        }
        var continentEntity = new Continent();
        continentEntity.setName(name);
        continentRepo.save(continentEntity);

        log.atInfo().log("Continent '{}' successfully saved", name);
        return continentName;
    }

    @Override
    public List<Continent> getAllContinents(SortDirection sortDirection) {
        log.atInfo().log("Getting a list of all continents ordered {}", sortDirection);
        if (sortDirection == SortDirection.ASCENDING) {
            return continentRepo.findAllOrderByUpdatedOnOrCreatedOnAsc();
        }
        return continentRepo.findAllOrderByUpdatedOnOrCreatedOnDesc();
    }

    @Override
    public void deleteContinent(ContinentName continentName) {
        String name = continentName.name();
        log.atInfo().log("Deleting continent '{}'", name);
        if (continentRepo.hasContinentCountries(name)) {
            throw new BaseApiException("Continent still contains countries", ErrorCode.RESOURCE_HAS_DEPENDENCIES, name);
        }
        int deletedElements = continentRepo.deleteByName(name);
        if (deletedElements == 0) {
            throw new BaseApiException("Continent not found", ErrorCode.RESOURCE_NOT_FOUND, name);
        }
        log.atInfo().log("Continent '{}' is deleted", name);
    }

    @Override
    public Continent getContinent(ContinentName continentName) {
        String name = continentName.name();
        log.atInfo().log("Getting a continent with name '{}'", name);
        var continent = continentRepo.findByName(name).orElseThrow(() -> new BaseApiException("Continent not found", ErrorCode.RESOURCE_NOT_FOUND, name));
        log.atInfo().log("Got a continent with name '{}'", name);

        return continent;
    }

    @Override
    public void updateContinent(ContinentName oldName, ContinentName newName) {
        log.atInfo().log("Updating a continent with name '{}'", oldName.name());
        if (continentRepo.findByName(newName.name()).isPresent()) {
            throw new BaseApiException("Continent name already exists", ErrorCode.NAME_ALREADY_EXISTS, newName.name());
        }
        var continent = continentRepo.findByName(oldName.name()).orElseThrow(() -> new BaseApiException("Continent not found", ErrorCode.RESOURCE_NOT_FOUND, oldName.name()));
        continent.setName(newName.name());
        continent.setUpdatedOn(LocalDateTime.now());
        continentRepo.save(continent);
        log.atInfo().log("Continent name updated to '{}'", newName.name());
    }
}
