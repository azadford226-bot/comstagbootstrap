package com.hivecontrolsolutions.comestag.entrypoint.web.admin;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.entity.PageResult;
import com.hivecontrolsolutions.comestag.core.domain.model.AccountDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.infrastructure.config.StripeBillingProperties;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.AccountEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.EventEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.PostEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.RfqEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.SubscriptionEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.AccountRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.ContactMessageRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.ConversationRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.EventRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.OrganizationRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.PostRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.RfqRepository;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.SubscriptionRepository;
import com.stripe.exception.StripeException;
import com.stripe.model.Subscription;
import com.stripe.net.RequestOptions;
import com.stripe.param.SubscriptionCancelParams;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Processor
@RestController
@RequiredArgsConstructor
@RequestMapping("/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminManagementProcessor {

    private final AccountRepository accountRepository;
    private final OrganizationRepository organizationRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final RfqRepository rfqRepository;
    private final PostRepository postRepository;
    private final EventRepository eventRepository;
    private final ContactMessageRepository contactMessageRepository;
    private final ConversationRepository conversationRepository;
    private final StripeBillingProperties stripeBillingProperties;

    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> getOverview() {
        List<SubscriptionEntity> allSubs = subscriptionRepository.findAll();
        long activeSubs = allSubs.stream().filter(s -> "active".equalsIgnoreCase(s.getStatus())).count();
        long trialingSubs = allSubs.stream().filter(s -> "trialing".equalsIgnoreCase(s.getStatus())).count();
        long pastDueSubs = allSubs.stream().filter(s -> "past_due".equalsIgnoreCase(s.getStatus())).count();
        long canceledSubs = allSubs.stream().filter(s -> "canceled".equalsIgnoreCase(s.getStatus())).count();

        Map<String, Object> overview = new LinkedHashMap<>();
        overview.put("totalOrganizations", accountRepository.countByType(AccountType.ORG));
        overview.put("totalConsumers", accountRepository.countByType(AccountType.CONSUMER));
        overview.put("totalAdmins", accountRepository.countByType(AccountType.ADMIN));
        overview.put("pendingOrganizations", organizationRepository.countByApproved(false));
        overview.put("totalContactMessages", contactMessageRepository.count());
        overview.put("unreadContactMessages", contactMessageRepository.countByRead(false));
        overview.put("totalConversations", conversationRepository.count());
        overview.put("totalRfqs", rfqRepository.count());
        overview.put("openRfqs", rfqRepository.findByStatus(RfqEntity.RfqStatus.OPEN, PageRequest.of(0, 1)).getTotalElements());
        overview.put("totalPosts", postRepository.count());
        overview.put("totalEvents", eventRepository.count());
        overview.put("activeSubscriptions", activeSubs);
        overview.put("trialingSubscriptions", trialingSubs);
        overview.put("pastDueSubscriptions", pastDueSubs);
        overview.put("canceledSubscriptions", canceledSubs);
        overview.put("estimatedMrrUsd", activeSubs * stripeBillingProperties.getMonthlyPriceUsd());
        overview.put("monthlyPriceUsd", stripeBillingProperties.getMonthlyPriceUsd());
        overview.put("trialDays", stripeBillingProperties.getTrialDays());
        overview.put("stripeConfigured", stripeBillingProperties.isConfigured());
        return ResponseEntity.ok(overview);
    }

    @GetMapping("/accounts")
    public ResponseEntity<PageResult<Map<String, Object>>> listAccounts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 0);
        String query = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);

        List<AccountDm> filtered = accountRepository.findAll(Sort.by(Sort.Direction.DESC, "createdAt"))
                .stream()
                .map(AccountEntity::toDm)
                .filter(a -> type == null || type.isBlank() || a.getType().name().equalsIgnoreCase(type))
                .filter(a -> status == null || status.isBlank() || a.getStatus().name().equalsIgnoreCase(status))
                .filter(a -> query.isEmpty()
                        || (a.getDisplayName() != null && a.getDisplayName().toLowerCase(Locale.ROOT).contains(query))
                        || (a.getEmail() != null && a.getEmail().toLowerCase(Locale.ROOT).contains(query)))
                .toList();

        int from = Math.min(safePage * safeSize, filtered.size());
        int to = Math.min(from + safeSize, filtered.size());
        List<Map<String, Object>> pageItems = filtered.subList(from, to).stream()
                .map(this::toAccountSummary)
                .toList();

        Page<Map<String, Object>> resultPage = new PageImpl<>(pageItems, PageRequest.of(safePage, safeSize), filtered.size());
        return ResponseEntity.ok(PageResult.of(resultPage));
    }

    @PostMapping("/accounts/{accountId}/status")
    @Transactional
    public ResponseEntity<?> updateAccountStatus(
            @CurrentUserId UUID adminId,
            @PathVariable UUID accountId,
            @RequestBody Map<String, String> body) {
        String rawStatus = body == null ? null : body.get("status");
        if (rawStatus == null || rawStatus.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "status is required"));
        }
        AccountStatus targetStatus;
        try {
            targetStatus = AccountStatus.valueOf(rawStatus.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Invalid status. Expected ACTIVE, PENDING, or LOCKED."));
        }
        if (adminId.equals(accountId) && targetStatus != AccountStatus.ACTIVE) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "You cannot lock or deactivate your own administrator account."));
        }
        var accountOpt = accountRepository.findById(accountId);
        if (accountOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Account not found"));
        }
        accountRepository.changeStatus(targetStatus, accountId);
        if (targetStatus == AccountStatus.ACTIVE && accountOpt.get().toDm().getType() == AccountType.ORG) {
            organizationRepository.approve(accountId);
        }
        return ResponseEntity.ok(Map.of("accountId", accountId, "status", targetStatus.name()));
    }

    @DeleteMapping("/accounts/{accountId}")
    @Transactional
    public ResponseEntity<?> deleteAccount(@CurrentUserId UUID adminId, @PathVariable UUID accountId) {
        if (adminId.equals(accountId)) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "You cannot delete your own administrator account."));
        }
        if (!accountRepository.existsById(accountId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Account not found"));
        }

        // Cancel any active/trialing Stripe subscription before removing the account so Stripe never bills a deleted company.
        subscriptionRepository.findByAccountId(accountId).ifPresent(sub -> {
            String subId = sub.getStripeSubscriptionId();
            if (stripeBillingProperties.isConfigured()
                    && subId != null && !subId.isBlank()
                    && !"canceled".equalsIgnoreCase(sub.getStatus())) {
                try {
                    RequestOptions opts = RequestOptions.builder()
                            .setApiKey(stripeBillingProperties.getSecretKey())
                            .build();
                    Subscription stripeSub = Subscription.retrieve(subId, opts);
                    if (stripeSub != null && !"canceled".equalsIgnoreCase(stripeSub.getStatus())) {
                        stripeSub.cancel(SubscriptionCancelParams.builder().build(), opts);
                    }
                } catch (StripeException ex) {
                    log.error("Failed to cancel Stripe subscription {} before deleting account {}", subId, accountId, ex);
                    throw new IllegalStateException("Could not cancel active Stripe subscription before deleting account.");
                }
            }
        });

        accountRepository.deleteById(accountId);
        return ResponseEntity.ok(Map.of("deleted", true, "accountId", accountId));
    }

    @GetMapping("/subscriptions")
    public ResponseEntity<PageResult<Map<String, Object>>> listSubscriptions(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String status) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 0);

        List<SubscriptionEntity> filtered = subscriptionRepository.findAll(Sort.by(Sort.Direction.DESC, "updatedAt"))
                .stream()
                .filter(s -> status == null || status.isBlank() || status.equalsIgnoreCase(s.getStatus()))
                .toList();

        int from = Math.min(safePage * safeSize, filtered.size());
        int to = Math.min(from + safeSize, filtered.size());
        List<SubscriptionEntity> slice = filtered.subList(from, to);
        Map<UUID, AccountDm> accountsById = loadAccountsById(
                slice.stream().map(SubscriptionEntity::getAccountId).toList());
        List<Map<String, Object>> pageItems = slice.stream()
                .map(sub -> toSubscriptionSummary(sub, accountsById.get(sub.getAccountId())))
                .toList();

        Page<Map<String, Object>> resultPage = new PageImpl<>(pageItems, PageRequest.of(safePage, safeSize), filtered.size());
        return ResponseEntity.ok(PageResult.of(resultPage));
    }

    @GetMapping("/rfqs")
    public ResponseEntity<PageResult<Map<String, Object>>> listRfqs(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String status) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 0);
        PageRequest pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));

        Page<RfqEntity> rfqs;
        if (status != null && !status.isBlank()) {
            try {
                rfqs = rfqRepository.findByStatus(RfqEntity.RfqStatus.valueOf(status.trim().toUpperCase(Locale.ROOT)), pageable);
            } catch (IllegalArgumentException e) {
                rfqs = rfqRepository.findAll(pageable);
            }
        } else {
            rfqs = rfqRepository.findAll(pageable);
        }

        Map<UUID, AccountDm> accountsById = loadAccountsById(
                rfqs.getContent().stream().map(RfqEntity::getOrganizationId).toList());
        Page<Map<String, Object>> mapped = rfqs.map(rfq -> toRfqSummary(rfq, accountsById.get(rfq.getOrganizationId())));
        return ResponseEntity.ok(PageResult.of(mapped));
    }

    @PostMapping("/rfqs/{rfqId}/status")
    @Transactional
    public ResponseEntity<?> updateRfqStatus(@PathVariable UUID rfqId, @RequestBody Map<String, String> body) {
        String rawStatus = body == null ? null : body.get("status");
        if (rawStatus == null || rawStatus.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "status is required"));
        }
        RfqEntity.RfqStatus targetStatus;
        try {
            targetStatus = RfqEntity.RfqStatus.valueOf(rawStatus.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Invalid RFQ status"));
        }
        return rfqRepository.findById(rfqId)
                .<ResponseEntity<?>>map(rfq -> {
                    rfq.setStatus(targetStatus);
                    rfqRepository.save(rfq);
                    return ResponseEntity.ok(Map.of("rfqId", rfqId, "status", targetStatus.name()));
                })
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "RFQ not found")));
    }

    @DeleteMapping("/rfqs/{rfqId}")
    @Transactional
    public ResponseEntity<?> deleteRfq(@PathVariable UUID rfqId) {
        if (!rfqRepository.existsById(rfqId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "RFQ not found"));
        }
        rfqRepository.deleteById(rfqId);
        return ResponseEntity.ok(Map.of("deleted", true, "rfqId", rfqId));
    }

    @GetMapping("/posts")
    public ResponseEntity<PageResult<Map<String, Object>>> listPosts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 0);
        Page<PostEntity> posts = postRepository.findLatest(PageRequest.of(safePage, safeSize));
        Map<UUID, AccountDm> accountsById = loadAccountsById(
                posts.getContent().stream().map(PostEntity::getOrgId).toList());
        return ResponseEntity.ok(PageResult.of(posts.map(p -> toPostSummary(p, accountsById.get(p.getOrgId())))));
    }

    @DeleteMapping("/posts/{postId}")
    @Transactional
    public ResponseEntity<?> deletePost(@PathVariable UUID postId) {
        if (!postRepository.existsById(postId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Post not found"));
        }
        postRepository.deleteById(postId);
        return ResponseEntity.ok(Map.of("deleted", true, "postId", postId));
    }

    @GetMapping("/events")
    public ResponseEntity<PageResult<Map<String, Object>>> listEvents(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 0);
        Page<EventEntity> events = eventRepository.findAll(PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));
        Map<UUID, AccountDm> accountsById = loadAccountsById(
                events.getContent().stream().map(EventEntity::getOrgId).toList());
        return ResponseEntity.ok(PageResult.of(events.map(e -> toEventSummary(e, accountsById.get(e.getOrgId())))));
    }

    @DeleteMapping("/events/{eventId}")
    @Transactional
    public ResponseEntity<?> deleteEvent(@PathVariable UUID eventId) {
        if (!eventRepository.existsById(eventId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Event not found"));
        }
        eventRepository.deleteById(eventId);
        return ResponseEntity.ok(Map.of("deleted", true, "eventId", eventId));
    }

    @DeleteMapping("/contact-messages/{messageId}")
    @Transactional
    public ResponseEntity<?> deleteContactMessage(@PathVariable UUID messageId) {
        if (!contactMessageRepository.existsById(messageId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Message not found"));
        }
        contactMessageRepository.deleteById(messageId);
        return ResponseEntity.ok(Map.of("deleted", true, "messageId", messageId));
    }

    private Map<UUID, AccountDm> loadAccountsById(Collection<UUID> ids) {
        Set<UUID> uniqueIds = ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        if (uniqueIds.isEmpty()) {
            return Map.of();
        }
        return accountRepository.findAllById(uniqueIds).stream()
                .map(AccountEntity::toDm)
                .collect(Collectors.toMap(AccountDm::getId, a -> a, (a, b) -> a));
    }

    private Map<String, Object> toAccountSummary(AccountDm account) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", account.getId());
        map.put("displayName", account.getDisplayName());
        map.put("email", account.getEmail());
        map.put("type", account.getType().name());
        map.put("status", account.getStatus().name());
        map.put("emailVerified", Boolean.TRUE.equals(account.getEmailVerified()));
        map.put("createdAt", account.getCreatedAt());
        return map;
    }

    private Map<String, Object> toSubscriptionSummary(SubscriptionEntity sub, AccountDm account) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", sub.getId());
        map.put("accountId", sub.getAccountId());
        map.put("organizationName", account != null ? account.getDisplayName() : "Unknown");
        map.put("email", account != null ? account.getEmail() : "");
        map.put("stripeCustomerId", sub.getStripeCustomerId());
        map.put("stripeSubscriptionId", sub.getStripeSubscriptionId());
        map.put("status", sub.getStatus());
        map.put("trialEndsAt", sub.getTrialEndsAt());
        map.put("currentPeriodEndsAt", sub.getCurrentPeriodEndsAt());
        map.put("cancelAtPeriodEnd", sub.isCancelAtPeriodEnd());
        map.put("updatedAt", sub.getUpdatedAt());
        return map;
    }

    private Map<String, Object> toRfqSummary(RfqEntity rfq, AccountDm account) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", rfq.getId());
        map.put("organizationId", rfq.getOrganizationId());
        map.put("organizationName", account != null ? account.getDisplayName() : "Unknown");
        map.put("title", rfq.getTitle());
        map.put("category", rfq.getCategory());
        map.put("budget", rfq.getBudget());
        map.put("budgetCurrency", rfq.getBudgetCurrency());
        map.put("status", rfq.getStatus().name());
        map.put("visibility", rfq.getVisibility().name());
        map.put("deadline", rfq.getDeadline());
        map.put("createdAt", rfq.getCreatedAt());
        return map;
    }

    private Map<String, Object> toPostSummary(PostEntity post, AccountDm account) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", post.getId());
        map.put("orgId", post.getOrgId());
        map.put("organizationName", account != null ? account.getDisplayName() : "Unknown");
        map.put("body", post.getBody());
        map.put("reactionsCount", post.getReactionsCount());
        map.put("commentsCount", post.getCommentsCount());
        map.put("views", post.getViews());
        map.put("createdAt", post.getCreatedAt());
        return map;
    }

    private Map<String, Object> toEventSummary(EventEntity event, AccountDm account) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", event.getId());
        map.put("orgId", event.getOrgId());
        map.put("organizationName", account != null ? account.getDisplayName() : "Unknown");
        map.put("title", event.getTitle());
        map.put("mode", event.getMode() != null ? event.getMode().name() : "");
        map.put("startAt", event.getStartAt());
        map.put("registeredCount", event.getRegisteredCount());
        map.put("viewers", event.getViewers());
        map.put("createdAt", event.getCreatedAt());
        return map;
    }
}
