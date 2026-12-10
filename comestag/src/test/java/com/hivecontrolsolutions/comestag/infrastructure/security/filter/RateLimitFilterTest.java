package com.hivecontrolsolutions.comestag.infrastructure.security.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hivecontrolsolutions.comestag.infrastructure.security.ratelimit.RateLimitService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RateLimitFilterTest {

    private final RateLimitService rateLimitService = mock(RateLimitService.class);
    private final RateLimitFilter filter = new RateLimitFilter(rateLimitService, new ObjectMapper());

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(filter, "proxySharedSecret", "proxy-secret");
        when(rateLimitService.allowLogin(anyString())).thenReturn(true);
    }

    private MockHttpServletRequest login() {
        var request = new MockHttpServletRequest("POST", "/v1/auth/login");
        request.setRemoteAddr("10.0.0.5");
        return request;
    }

    @Test
    void usesVisitorIpRelayedByTrustedProxy() throws Exception {
        var request = login();
        request.addHeader("X-Real-IP", "76.76.21.1");
        request.addHeader(RateLimitFilter.CLIENT_IP_HEADER, "203.0.113.7");
        request.addHeader(RateLimitFilter.PROXY_SECRET_HEADER, "proxy-secret");

        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        verify(rateLimitService).allowLogin("203.0.113.7");
    }

    @Test
    void ignoresRelayedIpWithoutTheSecretAndSpoofedForwardedFor() throws Exception {
        var request = login();
        request.addHeader("X-Forwarded-For", "1.2.3.4");
        request.addHeader("X-Real-IP", "198.51.100.9");
        request.addHeader(RateLimitFilter.CLIENT_IP_HEADER, "203.0.113.7");
        request.addHeader(RateLimitFilter.PROXY_SECRET_HEADER, "wrong");

        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        verify(rateLimitService).allowLogin("198.51.100.9");
    }
}
