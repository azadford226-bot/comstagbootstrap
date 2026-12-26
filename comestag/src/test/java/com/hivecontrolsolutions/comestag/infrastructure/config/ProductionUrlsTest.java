package com.hivecontrolsolutions.comestag.infrastructure.config;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.ResourcePropertySource;
import org.springframework.mock.env.MockEnvironment;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

class ProductionUrlsTest {

    @Test
    void verificationAndBillingLinksUseFrontendOrigin() throws IOException {
        MockEnvironment environment = new MockEnvironment()
                .withProperty("FRONTEND_URL", "https://frontend.example.com")
                .withProperty("APP_BASE_URL", "https://backend.example.com");
        environment.getPropertySources().addLast(
                new ResourcePropertySource("classpath:application-prod.properties"));

        assertThat(environment.getProperty("url.verification-code.verify"))
                .isEqualTo("https://frontend.example.com/verify-email");
        assertThat(environment.getProperty("url.email.restore"))
                .isEqualTo("https://frontend.example.com/restore-email");
        assertThat(environment.getProperty("billing.stripe.app-base-url"))
                .isEqualTo("https://frontend.example.com");
        assertThat(environment.getProperty("url.org.my-profile"))
                .isEqualTo("https://frontend.example.com/profile");
        assertThat(environment.getProperty("springdoc.api-docs.enabled")).isEqualTo("false");
        assertThat(environment.getProperty("springdoc.swagger-ui.enabled")).isEqualTo("false");
        assertThat(environment.getProperty("management.endpoints.web.exposure.include")).isEqualTo("health");
    }
}
