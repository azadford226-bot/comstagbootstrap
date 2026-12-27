package com.hivecontrolsolutions.comestag.infrastructure.config;

import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.AccountEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.AccountRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;

/**
 * Creates or restores the admin account named by ADMIN_EMAIL / ADMIN_PASSWORD on startup,
 * so operators can regain admin access without editing the database. The configured
 * password is the source of truth: it is applied (and the account unlocked) on every start.
 */
@Slf4j
@Component
public class AdminBootstrap implements ApplicationRunner {

    static final int MIN_PASSWORD_LENGTH = 12;
    // Passwords published in the repository's migrations and docs.
    private static final Set<String> KNOWN_PASSWORDS = Set.of("Admin@123!", "Admin123!", "Test123!");

    private final AccountRepository accountRepository;
    private final PasswordEncoder passwordEncoder;
    private final String email;
    private final String password;

    public AdminBootstrap(AccountRepository accountRepository,
                          PasswordEncoder passwordEncoder,
                          @Value("${app.admin.email:}") String email,
                          @Value("${app.admin.password:}") String password) {
        this.accountRepository = accountRepository;
        this.passwordEncoder = passwordEncoder;
        this.email = unquote(email).toLowerCase();
        this.password = unquote(password);
    }

    // Dashboard values are often pasted with surrounding quotes or whitespace, which would
    // silently become part of the password.
    static String unquote(String value) {
        String v = value == null ? "" : value.trim();
        if (v.length() >= 2 && (v.charAt(0) == '"' || v.charAt(0) == '\'') && v.charAt(v.length() - 1) == v.charAt(0)) {
            v = v.substring(1, v.length() - 1).trim();
        }
        return v;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (email.isEmpty() && password.isEmpty()) {
            log.info("Admin bootstrap: ADMIN_EMAIL/ADMIN_PASSWORD not set; leaving admin accounts unchanged.");
            return;
        }
        if (email.isEmpty() || !email.contains("@")) {
            log.error("Admin bootstrap skipped: ADMIN_EMAIL is missing or invalid.");
            return;
        }
        if (password.length() < MIN_PASSWORD_LENGTH || KNOWN_PASSWORDS.contains(password)) {
            log.error("Admin bootstrap skipped: ADMIN_PASSWORD must be at least {} characters and not a published default.",
                    MIN_PASSWORD_LENGTH);
            return;
        }

        var existing = accountRepository.findByEmail(email);
        if (existing.isPresent()) {
            AccountEntity account = existing.get();
            var current = account.toDm();
            if (current.getType() != AccountType.ADMIN) {
                log.error("Admin bootstrap skipped: {} belongs to a non-admin account.", email);
                return;
            }
            boolean changed = false;
            if (!passwordEncoder.matches(password, current.getPasswordHash())) {
                account.setPasswordHash(passwordEncoder.encode(password));
                changed = true;
            }
            if (current.getStatus() != AccountStatus.ACTIVE || !Boolean.TRUE.equals(current.getEmailVerified())) {
                account.setStatus(AccountStatus.ACTIVE);
                account.setEmailVerified(true);
                changed = true;
            }
            if (changed) {
                accountRepository.save(account);
                log.info("Admin bootstrap: restored admin account {}.", email);
            }
            return;
        }

        accountRepository.save(AccountEntity.builder()
                .type(AccountType.ADMIN)
                .displayName("Administrator")
                .email(email)
                .passwordHash(passwordEncoder.encode(password))
                .status(AccountStatus.ACTIVE)
                .emailVerified(true)
                .build());
        log.info("Admin bootstrap: created admin account {}.", email);
    }
}
