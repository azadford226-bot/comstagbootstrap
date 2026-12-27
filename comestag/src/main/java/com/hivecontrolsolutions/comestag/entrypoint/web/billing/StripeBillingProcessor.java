package com.hivecontrolsolutions.comestag.entrypoint.web.billing;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.infrastructure.config.StripeBillingProperties;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.SubscriptionEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.AccountRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.SubscriptionRepository;
import com.stripe.exception.EventDataObjectDeserializationException;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.exception.StripeException;
import com.stripe.model.Customer;
import com.stripe.model.Event;
import com.stripe.model.EventDataObjectDeserializer;
import com.stripe.model.Invoice;
import com.stripe.model.StripeObject;
import com.stripe.model.Subscription;
import com.stripe.model.checkout.Session;
import com.stripe.net.RequestOptions;
import com.stripe.net.Webhook;
import com.stripe.param.CustomerCreateParams;
import com.stripe.param.checkout.SessionCreateParams;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/billing")
public class StripeBillingProcessor {
    private static final Set<String> EXISTING_SUBSCRIPTION_STATUSES =
            Set.of("trialing", "active", "past_due", "unpaid", "incomplete");

    private final StripeBillingProperties properties;
    private final AccountRepository accountRepository;
    private final SubscriptionRepository subscriptionRepository;

    @PreAuthorize("hasRole('ORG') and hasAuthority('Profile_ACTIVE')")
    @GetMapping("/subscription")
    public ResponseEntity<?> getSubscription(@CurrentUserId UUID accountId) {
        return subscriptionRepository.findByAccountId(accountId)
                .<ResponseEntity<?>>map(subscription -> ResponseEntity.ok(toResponse(subscription)))
                .orElseGet(() -> ResponseEntity.ok(emptySubscriptionResponse()));
    }

    @PreAuthorize("hasRole('ORG') and hasAuthority('Profile_ACTIVE')")
    @PostMapping("/checkout")
    @Transactional
    public ResponseEntity<?> createCheckoutSession(@CurrentUserId UUID accountId) throws StripeException {
        if (!properties.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Billing is not configured"));
        }

        Optional<SubscriptionEntity> existingOpt = subscriptionRepository.findByAccountId(accountId);
        if (existingOpt.isPresent() && EXISTING_SUBSCRIPTION_STATUSES.contains(existingOpt.get().getStatus())) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Your organization already has a subscription on file. Use Manage subscription to update your plan or payment method."));
        }

        var account = accountRepository.findById(accountId).orElseThrow();
        RequestOptions requestOptions = stripeRequestOptions();

        SubscriptionEntity subscription = existingOpt.orElseGet(() -> {
            try {
                Customer customer = Customer.create(CustomerCreateParams.builder()
                        .setEmail(account.toDm().getEmail())
                        .setName(account.toDm().getDisplayName())
                        .putMetadata("accountId", accountId.toString())
                        .build(), requestOptions);
                SubscriptionEntity created = new SubscriptionEntity();
                created.setAccountId(accountId);
                created.setStripeCustomerId(customer.getId());
                created.setStatus("CHECKOUT_CREATED");
                return subscriptionRepository.save(created);
            } catch (StripeException exception) {
                throw new StripeCheckoutException(exception);
            }
        });

        boolean eligibleForTrial = isEligibleForTrial(subscription);
        String baseUrl = properties.getNormalizedAppBaseUrl();

        SessionCreateParams.SubscriptionData.Builder subDataBuilder = SessionCreateParams.SubscriptionData.builder()
                .putMetadata("accountId", accountId.toString());
        if (eligibleForTrial && properties.getTrialDays() > 0) {
            subDataBuilder.setTrialPeriodDays(properties.getTrialDays());
        }

        SessionCreateParams params = SessionCreateParams.builder()
                .setMode(SessionCreateParams.Mode.SUBSCRIPTION)
                .setCustomer(subscription.getStripeCustomerId())
                .setClientReferenceId(accountId.toString())
                .setPaymentMethodCollection(SessionCreateParams.PaymentMethodCollection.ALWAYS)
                .setAllowPromotionCodes(true)
                .setCustomerUpdate(SessionCreateParams.CustomerUpdate.builder()
                        .setAddress(SessionCreateParams.CustomerUpdate.Address.AUTO)
                        .setName(SessionCreateParams.CustomerUpdate.Name.AUTO)
                        .build())
                .setSuccessUrl(baseUrl + "/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}")
                .setCancelUrl(baseUrl + "/billing?checkout=cancelled")
                .setSubscriptionData(subDataBuilder.build())
                .addLineItem(SessionCreateParams.LineItem.builder()
                        .setPrice(properties.getPriceId())
                        .setQuantity(1L)
                        .build())
                .build();

        Session session = Session.create(params, requestOptions);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "checkoutUrl", session.getUrl(),
                "sessionId", session.getId(),
                "trialDays", eligibleForTrial ? properties.getTrialDays() : 0L));
    }

    @PreAuthorize("hasRole('ORG') and hasAuthority('Profile_ACTIVE')")
    @PostMapping("/checkout/sync")
    @Transactional
    public ResponseEntity<?> syncCheckoutSession(@CurrentUserId UUID accountId,
                                                 @RequestBody(required = false) Map<String, String> body) throws StripeException {
        if (!properties.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Billing is not configured"));
        }

        String sessionId = body == null ? null : body.get("sessionId");
        if (sessionId == null || sessionId.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Checkout sessionId is required"));
        }

        RequestOptions requestOptions = stripeRequestOptions();
        Session checkoutSession = Session.retrieve(sessionId, requestOptions);
        if (checkoutSession == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Checkout session not found"));
        }

        SubscriptionEntity local = subscriptionRepository.findByAccountId(accountId).orElse(null);
        boolean matchesCustomer = local != null && local.getStripeCustomerId() != null
                && local.getStripeCustomerId().equals(checkoutSession.getCustomer());
        boolean matchesAccount = accountId.toString().equals(checkoutSession.getClientReferenceId());
        if (!matchesCustomer && !matchesAccount) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Checkout session does not belong to this organization"));
        }

        if (checkoutSession.getSubscription() != null && !checkoutSession.getSubscription().isBlank()) {
            Subscription stripeSubscription = Subscription.retrieve(checkoutSession.getSubscription(), requestOptions);
            persistSubscription(stripeSubscription);
        }

        return subscriptionRepository.findByAccountId(accountId)
                .<ResponseEntity<?>>map(subscription -> ResponseEntity.ok(toResponse(subscription)))
                .orElseGet(() -> ResponseEntity.ok(emptySubscriptionResponse()));
    }

    @PreAuthorize("hasRole('ORG') and hasAuthority('Profile_ACTIVE')")
    @PostMapping("/portal")
    public ResponseEntity<?> createCustomerPortalSession(@CurrentUserId UUID accountId) throws StripeException {
        if (!properties.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Billing is not configured"));
        }
        Optional<SubscriptionEntity> subscriptionOpt = subscriptionRepository.findByAccountId(accountId);
        if (subscriptionOpt.isEmpty() || subscriptionOpt.get().getStripeCustomerId() == null
                || subscriptionOpt.get().getStripeCustomerId().isBlank()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "No billing account exists for this organization yet."));
        }

        var portalSession = com.stripe.model.billingportal.Session.create(
                com.stripe.param.billingportal.SessionCreateParams.builder()
                        .setCustomer(subscriptionOpt.get().getStripeCustomerId())
                        .setReturnUrl(properties.getNormalizedAppBaseUrl() + "/billing")
                        .build(),
                stripeRequestOptions());
        return ResponseEntity.ok(Map.of("portalUrl", portalSession.getUrl()));
    }

    @PostMapping("/webhook")
    @Transactional
    public ResponseEntity<Void> handleWebhook(@RequestBody String payload,
                                              @RequestHeader(value = "Stripe-Signature", required = false) String signature) {
        if (!properties.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }
        if (signature == null || signature.isBlank()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).build();
        }
        try {
            Event event = Webhook.constructEvent(payload, signature, properties.getWebhookSecret());
            processWebhookEvent(event);
            return ResponseEntity.ok().build();
        } catch (SignatureVerificationException exception) {
            log.warn("Rejected Stripe webhook due to invalid signature");
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).build();
        } catch (StripeException exception) {
            log.error("Failed to synchronize Stripe webhook event", exception);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    void processWebhookEvent(Event event) throws StripeException {
        String type = event.getType();
        if (type == null) {
            return;
        }
        Optional<StripeObject> dataObj = deserializeEventObject(event);
        if (type.startsWith("customer.subscription.")) {
            dataObj.filter(Subscription.class::isInstance)
                    .map(Subscription.class::cast)
                    .ifPresent(this::persistSubscription);
        } else if ("checkout.session.completed".equals(type)) {
            Optional<Session> sessionOpt = dataObj.filter(Session.class::isInstance).map(Session.class::cast);
            if (sessionOpt.isPresent()) {
                Session session = sessionOpt.get();
                if (session.getSubscription() != null && !session.getSubscription().isBlank()) {
                    Subscription stripeSub = Subscription.retrieve(session.getSubscription(), stripeRequestOptions());
                    persistSubscription(stripeSub);
                }
            }
        } else if ("invoice.paid".equals(type) || "invoice.payment_failed".equals(type)) {
            Optional<Invoice> invoiceOpt = dataObj.filter(Invoice.class::isInstance).map(Invoice.class::cast);
            if (invoiceOpt.isPresent()) {
                Invoice invoice = invoiceOpt.get();
                if (invoice.getSubscription() != null && !invoice.getSubscription().isBlank()) {
                    Subscription stripeSub = Subscription.retrieve(invoice.getSubscription(), stripeRequestOptions());
                    persistSubscription(stripeSub);
                }
            }
        }
    }

    private Optional<StripeObject> deserializeEventObject(Event event) {
        EventDataObjectDeserializer deserializer = event.getDataObjectDeserializer();
        if (deserializer == null) {
            return Optional.empty();
        }
        Optional<StripeObject> safe = deserializer.getObject();
        if (safe.isPresent()) {
            return safe;
        }
        try {
            return Optional.ofNullable(deserializer.deserializeUnsafe());
        } catch (EventDataObjectDeserializationException exception) {
            log.warn("Could not deserialize Stripe event {} (type={}): {}",
                    event.getId(), event.getType(), exception.getMessage());
            return Optional.empty();
        }
    }

    void persistSubscription(Subscription stripeSubscription) {
        Optional<SubscriptionEntity> target = Optional.empty();
        if (stripeSubscription.getCustomer() != null) {
            target = subscriptionRepository.findByStripeCustomerId(stripeSubscription.getCustomer());
        }
        if (target.isEmpty() && stripeSubscription.getMetadata() != null) {
            String accountIdStr = stripeSubscription.getMetadata().get("accountId");
            if (accountIdStr != null && !accountIdStr.isBlank()) {
                try {
                    UUID accountId = UUID.fromString(accountIdStr);
                    target = subscriptionRepository.findByAccountId(accountId);
                    if (target.isEmpty() && stripeSubscription.getCustomer() != null) {
                        SubscriptionEntity created = new SubscriptionEntity();
                        created.setAccountId(accountId);
                        created.setStripeCustomerId(stripeSubscription.getCustomer());
                        target = Optional.of(created);
                    }
                } catch (IllegalArgumentException ignored) {
                    log.warn("Invalid accountId metadata on Stripe subscription {}", stripeSubscription.getId());
                }
            }
        }

        target.ifPresent(subscription -> {
            subscription.setStripeSubscriptionId(stripeSubscription.getId());
            if (stripeSubscription.getCustomer() != null) {
                subscription.setStripeCustomerId(stripeSubscription.getCustomer());
            }
            subscription.setStatus(stripeSubscription.getStatus());
            subscription.setTrialEndsAt(toInstant(stripeSubscription.getTrialEnd()));
            subscription.setCurrentPeriodEndsAt(toInstant(stripeSubscription.getCurrentPeriodEnd()));
            subscription.setCancelAtPeriodEnd(Boolean.TRUE.equals(stripeSubscription.getCancelAtPeriodEnd()));
            subscriptionRepository.save(subscription);
        });
    }

    boolean isEligibleForTrial(SubscriptionEntity subscription) {
        if (subscription == null) {
            return true;
        }
        return (subscription.getStripeSubscriptionId() == null || subscription.getStripeSubscriptionId().isBlank())
                && subscription.getTrialEndsAt() == null;
    }

    private Map<String, Object> emptySubscriptionResponse() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "NONE");
        body.put("trialEndsAt", "");
        body.put("currentPeriodEndsAt", "");
        body.put("cancelAtPeriodEnd", false);
        body.put("configured", properties.isConfigured());
        body.put("trialDays", properties.getTrialDays());
        body.put("monthlyPriceUsd", properties.getMonthlyPriceUsd());
        body.put("eligibleForTrial", true);
        body.put("hasStripeCustomer", false);
        return body;
    }

    private Map<String, Object> toResponse(SubscriptionEntity subscription) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", subscription.getStatus());
        body.put("trialEndsAt", subscription.getTrialEndsAt() == null ? "" : subscription.getTrialEndsAt().toString());
        body.put("currentPeriodEndsAt", subscription.getCurrentPeriodEndsAt() == null ? "" : subscription.getCurrentPeriodEndsAt().toString());
        body.put("cancelAtPeriodEnd", subscription.isCancelAtPeriodEnd());
        body.put("configured", properties.isConfigured());
        body.put("trialDays", properties.getTrialDays());
        body.put("monthlyPriceUsd", properties.getMonthlyPriceUsd());
        body.put("eligibleForTrial", isEligibleForTrial(subscription));
        body.put("hasStripeCustomer", subscription.getStripeCustomerId() != null && !subscription.getStripeCustomerId().isBlank());
        return body;
    }

    private RequestOptions stripeRequestOptions() {
        return RequestOptions.builder()
                .setApiKey(properties.getSecretKey())
                .build();
    }

    private Instant toInstant(Long epochSeconds) {
        return epochSeconds == null ? null : Instant.ofEpochSecond(epochSeconds);
    }

    private static class StripeCheckoutException extends RuntimeException {
        StripeCheckoutException(StripeException cause) {
            super(cause);
        }
    }
}