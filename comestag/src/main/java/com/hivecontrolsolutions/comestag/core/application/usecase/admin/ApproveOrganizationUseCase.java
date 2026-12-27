package com.hivecontrolsolutions.comestag.core.application.usecase.admin;

import com.hivecontrolsolutions.comestag.base.core.error.exception.BusinessException;
import com.hivecontrolsolutions.comestag.base.core.usecase.UsecaseWithoutOutput;
import com.hivecontrolsolutions.comestag.base.stereotype.UseCase;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import com.hivecontrolsolutions.comestag.core.domain.port.OrganizationPort;
import com.hivecontrolsolutions.comestag.core.domain.service.EmailNotification;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.UUID;

import static com.hivecontrolsolutions.comestag.base.core.error.entity.enums.InternalStatusError.ACCOUNT_NOT_EXIST;

@UseCase
@RequiredArgsConstructor
public class ApproveOrganizationUseCase implements UsecaseWithoutOutput<UUID> {
    
    private final OrganizationPort organizationPort;
    private final AccountPort accountPort;
    private final EmailNotification emailNotification;
    
    @Transactional
    @Override
    public void execute(UUID orgId) {
        organizationPort.getById(orgId)
                .orElseThrow(() -> new BusinessException(ACCOUNT_NOT_EXIST));
        var account = accountPort.getById(orgId)
                .orElseThrow(() -> new BusinessException(ACCOUNT_NOT_EXIST));
        
        organizationPort.approve(orgId);

        // Organization accounts register as PENDING; approval grants full platform access.
        if (account.isPending()) {
            accountPort.activate(AccountStatus.ACTIVE, orgId);
            runAfterCommit(() -> emailNotification.sendOrganizationApprovedEmail(
                    account.getDisplayName(), account.getEmail()));
        }
    }

    private static void runAfterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                action.run();
            }
        });
    }
}
