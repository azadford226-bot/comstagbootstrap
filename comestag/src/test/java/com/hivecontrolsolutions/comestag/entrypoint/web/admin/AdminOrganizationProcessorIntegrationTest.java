package com.hivecontrolsolutions.comestag.entrypoint.web.admin;

import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Deliberately not @Transactional: a test transaction would keep the persistence
 * session open and hide lazy-loading failures that occur in real requests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AdminOrganizationProcessorIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AccountPort accountPort;

    @Test
    @WithMockUser(roles = "ADMIN")
    void adminCanListAndApprovePendingOrganization() throws Exception {
        String email = "pending-" + UUID.randomUUID().toString().substring(0, 8) + "@approval-example.com";
        mockMvc.perform(post("/v1/auth/register/org")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Pending Org",
                                  "industryId": 1,
                                  "whoWeAre": "We build products",
                                  "whatWeDo": "Software services",
                                  "size": "11-50",
                                  "established": "2020-01-01",
                                  "website": "https://approval-example.com",
                                  "country": "Egypt",
                                  "city": "Cairo",
                                  "email": "%s",
                                  "password": "SecurePass123!"
                                }
                                """.formatted(email)))
                .andExpect(status().isCreated());
        UUID orgId = accountPort.getByEmail(email).orElseThrow().getId();

        mockMvc.perform(get("/v1/admin/organizations/pending").param("page", "0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].id", hasItem(orgId.toString())));

        mockMvc.perform(post("/v1/admin/organizations/{orgId}/approve", orgId))
                .andExpect(status().is2xxSuccessful());

        assertThat(accountPort.getById(orgId).orElseThrow().getStatus()).isEqualTo(AccountStatus.ACTIVE);
    }
}
