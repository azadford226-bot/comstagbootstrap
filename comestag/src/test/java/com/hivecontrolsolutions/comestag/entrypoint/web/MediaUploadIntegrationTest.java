package com.hivecontrolsolutions.comestag.entrypoint.web;

import com.hivecontrolsolutions.comestag.core.application.usecase.media.UploadMediaUseCase;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountStatus;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.infrastructure.security.entity.UserClaimsDto;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "app.cors.allowed-origins=https://frontend.example.com")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MediaUploadIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @MockitoBean private UploadMediaUseCase uploadMediaUseCase;

    @Test
    void authenticatedProfileImageUploadReachesMediaUseCase() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile("file", "image.png", "image/png", new byte[]{1, 2, 3});
        var principal = UserClaimsDto.builder()
                .id(userId).type(AccountType.CONSUMER).status(AccountStatus.ACTIVE).build();
        var auth = new UsernamePasswordAuthenticationToken(principal, null, List.of(
                new SimpleGrantedAuthority("ROLE_CONSUMER"),
                new SimpleGrantedAuthority("Profile_ACTIVE")));
        when(uploadMediaUseCase.execute(argThat(input -> userId.equals(input.userId())))).thenReturn(mediaId);

        mockMvc.perform(multipart("/v1/media/profile/image").file(file).with(authentication(auth)))
                .andExpect(status().isOk())
                .andExpect(content().json("\"" + mediaId + "\""));

        verify(uploadMediaUseCase).execute(argThat(input -> userId.equals(input.userId())
                && "image.png".equals(input.file().getOriginalFilename())
                && "profile".equals(input.fileDir())));
    }

    @Test
    void anonymousUploadIsRejected() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "image.png", "image/png", new byte[]{1});
        mockMvc.perform(multipart("/v1/media/profile/image").file(file))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void directUploadPreflightAllowsAuthorizationHeader() throws Exception {
        mockMvc.perform(options("/v1/media/profile/image")
                        .header("Origin", "https://frontend.example.com")
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "https://frontend.example.com"))
                .andExpect(header().string("Access-Control-Allow-Headers", "authorization,content-type"));
    }
}
