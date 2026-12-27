package com.hivecontrolsolutions.comestag.entrypoint.web.admin;

import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.infrastructure.config.StripeBillingProperties;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminManagementProcessorTest {

    @Mock private AccountRepository accountRepository;
    @Mock private OrganizationRepository organizationRepository;
    @Mock private SubscriptionRepository subscriptionRepository;
    @Mock private RfqRepository rfqRepository;
    @Mock private PostRepository postRepository;
    @Mock private EventRepository eventRepository;
    @Mock private ContactMessageRepository contactMessageRepository;
    @Mock private ConversationRepository conversationRepository;

    private StripeBillingProperties stripeProps;
    private AdminManagementProcessor processor;

    @BeforeEach
    void setUp() {
        stripeProps = new StripeBillingProperties();
        stripeProps.setSecretKey("sk_test");
        stripeProps.setPriceId("price_49");
        stripeProps.setWebhookSecret("whsec_test");
        stripeProps.setMonthlyPriceUsd(49);
        stripeProps.setTrialDays(90);

        processor = new AdminManagementProcessor(
                accountRepository,
                organizationRepository,
                subscriptionRepository,
                rfqRepository,
                postRepository,
                eventRepository,
                contactMessageRepository,
                conversationRepository,
                stripeProps
        );
    }

    @Test
    void getOverviewComputesEstimatedMrrAndPlatformCounts() {
        SubscriptionEntity activeSub = new SubscriptionEntity();
        activeSub.setStatus("active");
        SubscriptionEntity trialingSub = new SubscriptionEntity();
        trialingSub.setStatus("trialing");

        when(subscriptionRepository.findAll()).thenReturn(List.of(activeSub, trialingSub));
        when(accountRepository.countByType(AccountType.ORG)).thenReturn(12L);
        when(accountRepository.countByType(AccountType.CONSUMER)).thenReturn(4L);
        when(accountRepository.countByType(AccountType.ADMIN)).thenReturn(1L);
        when(organizationRepository.countByApproved(false)).thenReturn(2L);
        when(contactMessageRepository.count()).thenReturn(7L);
        when(contactMessageRepository.countByRead(false)).thenReturn(3L);
        when(conversationRepository.count()).thenReturn(9L);
        when(rfqRepository.count()).thenReturn(5L);
        when(rfqRepository.findByStatus(eq(RfqEntity.RfqStatus.OPEN), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), Pageable.ofSize(1), 3));
        when(postRepository.count()).thenReturn(20L);
        when(eventRepository.count()).thenReturn(6L);

        ResponseEntity<Map<String, Object>> response = processor.getOverview();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("totalOrganizations", 12L)
                .containsEntry("activeSubscriptions", 1L)
                .containsEntry("trialingSubscriptions", 1L)
                .containsEntry("estimatedMrrUsd", 49L)
                .containsEntry("stripeConfigured", true)
                .containsEntry("openRfqs", 3L);
    }

    @Test
    void updateAccountStatusPreventsAdminSelfLockout() {
        UUID adminId = UUID.randomUUID();
        ResponseEntity<?> response = processor.updateAccountStatus(adminId, adminId, Map.of("status", "LOCKED"));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void updateAccountStatusLocksOtherAccount() {
        UUID adminId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        var entity = com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.AccountEntity.builder()
                .id(targetId)
                .type(AccountType.ORG)
                .displayName("Acme")
                .email("acme@example.com")
                .passwordHash("hash")
                .status(AccountStatus.ACTIVE)
                .emailVerified(true)
                .build();
        when(accountRepository.findById(targetId)).thenReturn(Optional.of(entity));

        ResponseEntity<?> response = processor.updateAccountStatus(adminId, targetId, Map.of("status", "LOCKED"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(accountRepository).changeStatus(AccountStatus.LOCKED, targetId);
    }

    @Test
    void updateAccountStatusApprovesOrganizationWhenActivatingOrg() {
        UUID adminId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        var entity = com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.AccountEntity.builder()
                .id(targetId)
                .type(AccountType.ORG)
                .displayName("Pending Org")
                .email("pending@example.com")
                .passwordHash("hash")
                .status(AccountStatus.PENDING)
                .emailVerified(true)
                .build();
        when(accountRepository.findById(targetId)).thenReturn(Optional.of(entity));

        ResponseEntity<?> response = processor.updateAccountStatus(adminId, targetId, Map.of("status", "ACTIVE"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(accountRepository).changeStatus(AccountStatus.ACTIVE, targetId);
        verify(organizationRepository).approve(targetId);
    }

    @Test
    void deleteAccountPreventsAdminSelfDeletion() {
        UUID adminId = UUID.randomUUID();
        ResponseEntity<?> response = processor.deleteAccount(adminId, adminId);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void updateRfqStatusUpdatesExistingRfq() {
        UUID rfqId = UUID.randomUUID();
        RfqEntity rfq = RfqEntity.builder().id(rfqId).status(RfqEntity.RfqStatus.OPEN).build();
        when(rfqRepository.findById(rfqId)).thenReturn(Optional.of(rfq));

        ResponseEntity<?> response = processor.updateRfqStatus(rfqId, Map.of("status", "CLOSED"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(rfq.getStatus()).isEqualTo(RfqEntity.RfqStatus.CLOSED);
        verify(rfqRepository).save(rfq);
    }
}
