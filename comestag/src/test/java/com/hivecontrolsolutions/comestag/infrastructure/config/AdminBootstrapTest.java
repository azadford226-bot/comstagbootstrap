package com.hivecontrolsolutions.comestag.infrastructure.config;

import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.AccountEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.AccountRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminBootstrapTest {

    private static final String PASSWORD = "a-strong-admin-password";
    private final AccountRepository repo = mock(AccountRepository.class);
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(4);

    @Test
    void createsActiveAdminWhenNoneExists() {
        when(repo.findByEmail("owner@comstag.com")).thenReturn(Optional.empty());

        new AdminBootstrap(repo, encoder, " Owner@Comstag.com ", PASSWORD).run(null);

        ArgumentCaptor<AccountEntity> saved = ArgumentCaptor.forClass(AccountEntity.class);
        verify(repo).save(saved.capture());
        var admin = saved.getValue().toDm();
        assertThat(admin.getType()).isEqualTo(AccountType.ADMIN);
        assertThat(admin.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(admin.getEmail()).isEqualTo("owner@comstag.com");
        assertThat(encoder.matches(PASSWORD, admin.getPasswordHash())).isTrue();
    }

    @Test
    void unlocksExistingAdminAndAppliesConfiguredPassword() {
        AccountEntity locked = account(AccountType.ADMIN, AccountStatus.LOCKED, encoder.encode("Admin@123!"));
        when(repo.findByEmail("admin@comstag.com")).thenReturn(Optional.of(locked));

        new AdminBootstrap(repo, encoder, "admin@comstag.com", PASSWORD).run(null);

        verify(repo).save(locked);
        assertThat(locked.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(encoder.matches(PASSWORD, locked.toDm().getPasswordHash())).isTrue();
    }

    @Test
    void neverPromotesOrModifiesNonAdminAccounts() {
        AccountEntity org = account(AccountType.ORG, AccountStatus.ACTIVE, encoder.encode("org-password-123"));
        when(repo.findByEmail("org@example.com")).thenReturn(Optional.of(org));

        new AdminBootstrap(repo, encoder, "org@example.com", PASSWORD).run(null);

        verify(repo, never()).save(any());
    }

    @Test
    void ignoresQuotesAndWhitespacePastedAroundTheValues() {
        when(repo.findByEmail("owner@comstag.com")).thenReturn(Optional.empty());

        new AdminBootstrap(repo, encoder, "\"owner@comstag.com\"", " '" + PASSWORD + "'\n").run(null);

        ArgumentCaptor<AccountEntity> saved = ArgumentCaptor.forClass(AccountEntity.class);
        verify(repo).save(saved.capture());
        assertThat(saved.getValue().toDm().getEmail()).isEqualTo("owner@comstag.com");
        assertThat(encoder.matches(PASSWORD, saved.getValue().toDm().getPasswordHash())).isTrue();
    }

    @Test
    void rejectsShortOrPublishedPasswords() {
        new AdminBootstrap(repo, encoder, "admin@comstag.com", "short").run(null);
        new AdminBootstrap(repo, encoder, "admin@comstag.com", "Admin@123!").run(null);

        verify(repo, never()).findByEmail(any());
        verify(repo, never()).save(any());
    }

    private AccountEntity account(AccountType type, AccountStatus status, String hash) {
        return AccountEntity.builder()
                .type(type)
                .displayName("x")
                .email("x@example.com")
                .passwordHash(hash)
                .status(status)
                .emailVerified(true)
                .build();
    }
}
