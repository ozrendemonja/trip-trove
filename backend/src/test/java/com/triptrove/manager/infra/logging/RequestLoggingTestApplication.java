package com.triptrove.manager.infra.logging;

import com.triptrove.manager.application.controller.ItineraryEntryController;
import com.triptrove.manager.application.controller.TripController;
import com.triptrove.manager.domain.repo.AttractionRepo;
import com.triptrove.manager.domain.repo.ItineraryEntryRepo;
import com.triptrove.manager.domain.repo.ItineraryRepo;
import com.triptrove.manager.domain.repo.TripAttractionRepo;
import com.triptrove.manager.domain.repo.TripRepo;
import com.triptrove.manager.domain.service.ItineraryDayEditor;
import com.triptrove.manager.domain.service.ItineraryEntryEditor;
import com.triptrove.manager.domain.service.ItineraryScheduling;
import com.triptrove.manager.domain.service.ItineraryStayEditor;
import com.triptrove.manager.domain.service.TripServiceImpl;
import com.triptrove.manager.infra.GlobalExceptionHandler;
import com.triptrove.manager.infra.ManagerProperties;
import com.triptrove.manager.infra.WebConfig;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.Filter;
import jakarta.servlet.ServletException;
import org.apache.logging.log4j.LogManager;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.nio.file.Path;

import static org.mockito.Mockito.mock;

@TestConfiguration(proxyBeanMethods = false)
@EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
@EnableConfigurationProperties(ManagerProperties.class)
@Import({WebConfig.class, GlobalExceptionHandler.class, RequestLogging.class, TripController.class})
class RequestLoggingTestApplication {
    static ConfigurableApplicationContext start(String profiles, Path directory) {
        // Logging reads the directory while Spring prepares its environment, before context initializers run.
        return new SpringApplicationBuilder(RequestLoggingTestApplication.class).registerShutdownHook(false)
                .run("--server.port=0", "--server.address=127.0.0.1", "--spring.main.banner-mode=off",
                        "--spring.profiles.active=" + profiles, "--TRIPTROVE_LOCAL_LOGS_DIR=" + directory);
    }

    static RestTestClient client(ConfigurableApplicationContext app) {
        var port = app.getEnvironment().getRequiredProperty("local.server.port");
        return RestTestClient.bindToServer().baseUrl("http://127.0.0.1:" + port).build();
    }

    @Bean
    TripRepo trips() {
        return mock(TripRepo.class);
    }

    @Bean
    ItineraryRepo itineraries() {
        return mock(ItineraryRepo.class);
    }

    @Bean
    ItineraryDayEditor dayEditor() {
        return mock(ItineraryDayEditor.class);
    }

    @Bean
    TripServiceImpl tripService(ManagerProperties properties, TripRepo trips, ItineraryRepo itineraries) {
        return new TripServiceImpl(properties, trips, mock(AttractionRepo.class), mock(TripAttractionRepo.class),
                itineraries, mock(ItineraryEntryRepo.class), mock(ItineraryEntryEditor.class));
    }

    @Bean
    ItineraryEntryController itineraryController(ItineraryDayEditor dayEditor) {
        return new ItineraryEntryController(mock(ItineraryScheduling.class), mock(ItineraryEntryEditor.class),
                mock(ItineraryStayEditor.class), dayEditor);
    }

    @Bean
    FilterRegistrationBean<Filter> escapingTestFilter() {
        var registration = new FilterRegistrationBean<Filter>((request, response, chain) -> {
            throw new ServletException("dummy-outer-dispatch-message\nsecond line", new IllegalStateException("dummy-inner-dispatch-message"));
        });
        registration.setDispatcherTypes(DispatcherType.REQUEST);
        registration.addUrlPatterns("/test-escaping-filter");
        return registration;
    }

    @Bean
    FilterRegistrationBean<Filter> errorDispatchProbe() {
        var registration = new FilterRegistrationBean<Filter>((request, response, chain) -> {
            LogManager.getLogger(TripServiceImpl.class).info("Getting trip with id '{}'", "dummy-error-dispatch");
            chain.doFilter(request, response);
        });
        registration.setDispatcherTypes(DispatcherType.ERROR);
        registration.addUrlPatterns("/error");
        return registration;
    }
}
