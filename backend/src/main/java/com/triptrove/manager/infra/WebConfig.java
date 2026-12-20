package com.triptrove.manager.infra;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.accept.ApiVersionParser;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;
import org.springframework.web.servlet.config.annotation.ApiVersionConfigurer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.time.Duration;
import java.util.List;

@Configuration(proxyBeanMethods = false)
public class WebConfig implements WebMvcConfigurer {
    public static final String V1 = "1";
    private static final String UNVERSIONED = "0";

    @Override
    public void configureApiVersioning(ApiVersionConfigurer versions) {
        // Only the literal header selects v1. Otherwise match unversioned handlers, not the latest API.
        ApiVersionParser<String> exactVersion = value -> V1.equals(value) ? V1 : UNVERSIONED;
        versions.useRequestHeader("x-api-version")
                .setVersionParser(exactVersion)
                .setDefaultVersion(UNVERSIONED);
    }

    @Bean
    CorsFilter corsFilter() {
        // Apply CORS even when MVC rejects a request before selecting a handler.
        var cors = new CorsConfiguration();
        cors.setAllowedOrigins(List.of("http://localhost:8085"));
        cors.addAllowedHeader(CorsConfiguration.ALL);
        cors.addAllowedMethod(CorsConfiguration.ALL);
        cors.setAllowCredentials(false);
        cors.setMaxAge(Duration.ofHours(1));

        var source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", cors);
        return new CorsFilter(source);
    }
}
