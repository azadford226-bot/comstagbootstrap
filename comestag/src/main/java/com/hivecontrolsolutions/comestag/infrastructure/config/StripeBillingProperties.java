package com.hivecontrolsolutions.comestag.infrastructure.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Getter
@Setter
@Configuration
@ConfigurationProperties(prefix = "billing.stripe")
public class StripeBillingProperties {
    private String secretKey = "";
    private String priceId = "";
    private String webhookSecret = "";
    private String appBaseUrl = "http://localhost:3000";
    private long trialDays = 90;
    private int monthlyPriceUsd = 49;

    public boolean isConfigured() {
        return !secretKey.isBlank() && !priceId.isBlank() && !webhookSecret.isBlank();
    }

    public String getNormalizedAppBaseUrl() {
        if (appBaseUrl == null || appBaseUrl.isBlank()) {
            return "http://localhost:3000";
        }
        return appBaseUrl.endsWith("/") ? appBaseUrl.substring(0, appBaseUrl.length() - 1) : appBaseUrl;
    }
}