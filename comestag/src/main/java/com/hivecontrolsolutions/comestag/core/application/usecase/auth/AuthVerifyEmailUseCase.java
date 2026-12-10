package com.hivecontrolsolutions.comestag.core.application.usecase.auth;

import com.hivecontrolsolutions.comestag.base.core.error.exception.BusinessException;
import com.hivecontrolsolutions.comestag.base.core.usecase.Usecase;
import com.hivecontrolsolutions.comestag.base.stereotype.UseCase;
import com.hivecontrolsolutions.comestag.core.application.entity.input.AuthVerifyOtpInput;
import com.hivecontrolsolutions.comestag.core.application.service.OtpService;
import com.hivecontrolsolutions.comestag.core.domain.model.VerificationCodeDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import com.hivecontrolsolutions.comestag.core.domain.port.OrganizationPort;
import com.hivecontrolsolutions.comestag.core.domain.port.VerificationCodePort;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

import static com.hivecontrolsolutions.comestag.base.core.error.entity.enums.InternalStatusError.*;

@UseCase
@RequiredArgsConstructor
public class AuthVerifyEmailUseCase implements Usecase<AuthVerifyOtpInput, Void> {

    private final AccountPort accountPort;
    private final VerificationCodePort verificationCodePort;
    private final OtpService otpService;
    private final OrganizationPort organizationPort;

    @Value("${app.organizations.auto-approve-on-email-verification:true}")
    private boolean autoApproveOrganizations;

    @Transactional
    @Override
    public Void execute(AuthVerifyOtpInput authOtpInput) {
        var accountDm = accountPort.getById(authOtpInput.userId())
                .orElseThrow(() -> new BusinessException(ACCOUNT_NOT_EXIST));
        if (accountDm.getEmailVerified())
            throw new BusinessException(ACCOUNT_EMAIL_ALREADY_VERIFIED);
        VerificationCodeDm verificationCodeDm = verificationCodePort.getByUserId(authOtpInput.userId());

        var codeHashed = otpService.getCodeHash(authOtpInput.code(), authOtpInput.userId().toString());

        if (!verificationCodeDm.verify(codeHashed, Instant.now()))
            throw new BusinessException(VERIFY_CODE_INVALID);
        verificationCodePort.updateOrSave(verificationCodeDm);

        if (!accountDm.getEmailVerified()) {
            accountPort.verifyEmail(accountDm.getId());
        }

        // Organizations otherwise wait for an administrator; confirming the email is enough here.
        if (autoApproveOrganizations && accountDm.getType() == AccountType.ORG && accountDm.isPending()) {
            organizationPort.approve(accountDm.getId());
            accountPort.activate(AccountStatus.ACTIVE, accountDm.getId());
        }
        return null;
    }

}
