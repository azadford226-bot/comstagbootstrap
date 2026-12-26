package com.hivecontrolsolutions.comestag.core.application.usecase.auth;

import com.hivecontrolsolutions.comestag.core.application.entity.input.AuthVerifyOtpInput;
import com.hivecontrolsolutions.comestag.core.application.service.OtpService;
import com.hivecontrolsolutions.comestag.core.domain.model.AccountDm;
import com.hivecontrolsolutions.comestag.core.domain.model.VerificationCodeDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import com.hivecontrolsolutions.comestag.core.domain.port.OrganizationPort;
import com.hivecontrolsolutions.comestag.core.domain.port.VerificationCodePort;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthVerifyEmailUseCaseTest {

    @Mock private AccountPort accountPort;
    @Mock private VerificationCodePort verificationCodePort;
    @Mock private OtpService otpService;
    @Mock private OrganizationPort organizationPort;

    @InjectMocks
    private AuthVerifyEmailUseCase useCase;

    private final UUID orgId = UUID.randomUUID();

    @BeforeEach
    void validCode() {
        when(accountPort.getById(orgId)).thenReturn(Optional.of(AccountDm.builder()
                .id(orgId).type(AccountType.ORG).status(AccountStatus.PENDING).emailVerified(false).build()));
        VerificationCodeDm code = mock(VerificationCodeDm.class);
        when(code.verify(any(), any())).thenReturn(true);
        when(verificationCodePort.getByUserId(orgId)).thenReturn(code);
        when(otpService.getCodeHash(anyString(), anyString())).thenReturn("hash");
    }

    @Test
    void verifyingEmailActivatesPendingOrganizationWhenAutoApproveIsOn() {
        ReflectionTestUtils.setField(useCase, "autoApproveOrganizations", true);

        useCase.execute(new AuthVerifyOtpInput(orgId, "code"));

        verify(accountPort).verifyEmail(orgId);
        verify(organizationPort).approve(orgId);
        verify(accountPort).activate(AccountStatus.ACTIVE, orgId);
    }

    @Test
    void verifyingEmailLeavesOrganizationPendingWhenAutoApproveIsOff() {
        ReflectionTestUtils.setField(useCase, "autoApproveOrganizations", false);

        useCase.execute(new AuthVerifyOtpInput(orgId, "code"));

        verify(accountPort).verifyEmail(orgId);
        verify(organizationPort, never()).approve(any());
        verify(accountPort, never()).activate(any(), any());
    }
}
