package com.hivecontrolsolutions.comestag.entrypoint.web.billing;

import com.hivecontrolsolutions.comestag.infrastructure.config.StripeBillingProperties;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.SubscriptionEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.AccountRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.SubscriptionRepository;
import com.stripe.model.Subscription;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class StripeBillingProcessorTest {

    @Mock
    private AccountRepository accountRepository;

    @Mock
    private SubscriptionRepository subscriptionRepository;

    private StripeBillingProperties properties;
    private StripeBillingProcessor processor;

    @BeforeEach
    void setUp() {
        properties = new StripeBillingProperties();
        properties.setSecretKey("sk_test_123");
        properties.setPriceId("price_test_49");
        properties.setWebhookSecret("whsec_test_123");
        properties.setAppBaseUrl("https://app.comstag.com/");
        properties.setTrialDays(90);
        properties.setMonthlyPriceUsd(49);
        processor = new StripeBillingProcessor(properties, accountRepository, subscriptionRepository);
    }

    @Test
    void getSubscriptionReturnsTrialEligibleDefaultsForNewOrganization() {
        UUID accountId = UUID.randomUUID();
        when(subscriptionRepository.findByAccountId(accountId)).thenReturn(Optional.empty());

        ResponseEntity<?> response = processor.getSubscription(accountId);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) response.getBody();
        assertThat(body).containsEntry("status", "NONE");
        assertThat(body).containsEntry("configured", true);
        assertThat(body).containsEntry("trialDays", 90L);
        assertThat(body).containsEntry("monthlyPriceUsd", 49);
        assertThat(body).containsEntry("eligibleForTrial", true);
        assertThat(body).containsEntry("hasStripeCustomer", false);
    }

    @Test
    void createCheckoutReturns503WhenStripeNotConfigured() throws Exception {
        properties.setSecretKey("");
        UUID accountId = UUID.randomUUID();

        ResponseEntity<?> response = processor.createCheckoutSession(accountId);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @Test
    void createCheckoutRejectsDuplicateActiveOrTrialingOrPastDueSubscription() throws Exception {
        UUID accountId = UUID.randomUUID();
        SubscriptionEntity existing = new SubscriptionEntity();
        existing.setAccountId(accountId);
        existing.setStripeCustomerId("cus_123");
        existing.setStripeSubscriptionId("sub_123");
        existing.setStatus("past_due");
        when(subscriptionRepository.findByAccountId(accountId)).thenReturn(Optional.of(existing));

        ResponseEntity<?> response = processor.createCheckoutSession(accountId);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void createPortalReturns404WhenNoBillingAccountExists() throws Exception {
        UUID accountId = UUID.randomUUID();
        when(subscriptionRepository.findByAccountId(accountId)).thenReturn(Optional.empty());

        ResponseEntity<?> response = processor.createCustomerPortalSession(accountId);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void handleWebhookRejectsMissingOrInvalidSignature() {
        ResponseEntity<Void> missingSig = processor.handleWebhook("{}", null);
        ResponseEntity<Void> badSig = processor.handleWebhook("{}", "t=123,v1=invalid");

        assertThat(missingSig.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(badSig.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void persistSubscriptionUpdatesStatusAndPreventsRepeatTrialAbuse() {
        UUID accountId = UUID.randomUUID();
        SubscriptionEntity entity = new SubscriptionEntity();
        entity.setAccountId(accountId);
        entity.setStripeCustomerId("cus_abc");
        entity.setStatus("CHECKOUT_CREATED");
        when(subscriptionRepository.findByStripeCustomerId("cus_abc")).thenReturn(Optional.of(entity));

        long trialEnd = Instant.now().plusSeconds(90L * 86400L).getEpochSecond();
        long periodEnd = Instant.now().plusSeconds(90L * 86400L).getEpochSecond();
        Subscription stripeSub = new Subscription();
        stripeSub.setId("sub_xyz");
        stripeSub.setCustomer("cus_abc");
        stripeSub.setStatus("trialing");
        stripeSub.setTrialEnd(trialEnd);
        stripeSub.setCurrentPeriodEnd(periodEnd);
        stripeSub.setCancelAtPeriodEnd(false);

        processor.persistSubscription(stripeSub);

        ArgumentCaptor<SubscriptionEntity> captor = ArgumentCaptor.forClass(SubscriptionEntity.class);
        verify(subscriptionRepository).save(captor.capture());
        SubscriptionEntity saved = captor.getValue();
        assertThat(saved.getStripeSubscriptionId()).isEqualTo("sub_xyz");
        assertThat(saved.getStatus()).isEqualTo("trialing");
        assertThat(saved.getTrialEndsAt()).isEqualTo(Instant.ofEpochSecond(trialEnd));
        assertThat(saved.isCancelAtPeriodEnd()).isFalse();
        assertThat(processor.isEligibleForTrial(saved)).isFalse();
    }

    @Test
    void normalizedAppBaseUrlStripsTrailingSlash() {
        assertThat(properties.getNormalizedAppBaseUrl()).isEqualTo("https://app.comstag.com");
    }
}
