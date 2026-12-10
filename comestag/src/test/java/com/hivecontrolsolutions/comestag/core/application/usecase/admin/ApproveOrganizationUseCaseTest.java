package com.hivecontrolsolutions.comestag.core.application.usecase.admin;

import com.hivecontrolsolutions.comestag.core.domain.model.AccountDm;
import com.hivecontrolsolutions.comestag.core.domain.model.OrganizationDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import com.hivecontrolsolutions.comestag.core.domain.port.OrganizationPort;
import com.hivecontrolsolutions.comestag.core.domain.service.EmailNotification;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ApproveOrganizationUseCaseTest {

    @Mock
    private OrganizationPort organizationPort;

    @Mock
    private AccountPort accountPort;

    @Mock
    private EmailNotification emailNotification;

    @InjectMocks
    private ApproveOrganizationUseCase useCase;

    private final UUID orgId = UUID.randomUUID();

    private void givenAccount(AccountStatus status) {
        when(organizationPort.getById(orgId)).thenReturn(Optional.of(OrganizationDm.builder().id(orgId).build()));
        when(accountPort.getById(orgId)).thenReturn(Optional.of(AccountDm.builder()
                .id(orgId).displayName("Acme").email("ops@acme.example").status(status).build()));
    }

    @Test
    void approvingPendingOrganizationActivatesAccountAndNotifiesIt() {
        givenAccount(AccountStatus.PENDING);

        useCase.execute(orgId);

        verify(organizationPort).approve(orgId);
        verify(accountPort).activate(AccountStatus.ACTIVE, orgId);
        verify(emailNotification).sendOrganizationApprovedEmail("Acme", "ops@acme.example");
    }

    @Test
    void approvingLockedOrganizationDoesNotUnlockIt() {
        givenAccount(AccountStatus.LOCKED);

        useCase.execute(orgId);

        verify(organizationPort).approve(orgId);
        verify(accountPort, never()).activate(any(), any());
        verify(emailNotification, never()).sendOrganizationApprovedEmail(any(), any());
    }
}
