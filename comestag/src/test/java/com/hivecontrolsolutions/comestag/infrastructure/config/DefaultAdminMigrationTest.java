package com.hivecontrolsolutions.comestag.infrastructure.config;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import static org.assertj.core.api.Assertions.assertThat;

class DefaultAdminMigrationTest {

    @Test
    void locksOnlyAdminAccountsWithPublishedPasswords() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:defaultAdminMigration;MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("CREATE TABLE accounts (id INT PRIMARY KEY, email VARCHAR(255), type VARCHAR(20), "
                + "password_hash VARCHAR(255), status VARCHAR(20), updated_at TIMESTAMP)");

        insert(jdbc, 1, "admin@comstag.com", "ADMIN",
                "$2a$10$n8BTO.VZAO1Y2v0WMbNm6ei4/IAlvWfqRr.X1dvnIdCT/uJaKLbyy");
        insert(jdbc, 2, "admin@comstag.com", "ADMIN",
                "$2a$10$N/uhgFD0aDnyalBvy4J4o.HaGUltOjHiDEKhLQSvPfGboR8siAvqq");
        insert(jdbc, 3, "tester@comstag.com", "ADMIN",
                "$2a$10$rmEN/4FN6wl8ZQ6xjPucSO4zls4UOjSVMHhRbtTWgX9V.I53WUtGW");
        insert(jdbc, 4, "admin@comstag.com", "ADMIN", "changed-password");
        insert(jdbc, 5, "tester@comstag.com", "CONSUMER",
                "$2a$10$rmEN/4FN6wl8ZQ6xjPucSO4zls4UOjSVMHhRbtTWgX9V.I53WUtGW");

        new ResourceDatabasePopulator(new ClassPathResource(
                "db/migration/V29__lock_default_admin_accounts.sql")).execute(dataSource);

        assertThat(jdbc.queryForList("SELECT status FROM accounts ORDER BY id", String.class))
                .containsExactly("LOCKED", "LOCKED", "LOCKED", "ACTIVE", "ACTIVE");
    }

    private static void insert(JdbcTemplate jdbc, int id, String email, String type, String hash) {
        jdbc.update("INSERT INTO accounts (id, email, type, password_hash, status) VALUES (?, ?, ?, ?, 'ACTIVE')",
                id, email, type, hash);
    }
}
