package com.hivecontrolsolutions.comestag.infrastructure.security.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hivecontrolsolutions.comestag.base.core.error.entity.ApiResponse;
import com.hivecontrolsolutions.comestag.infrastructure.security.ratelimit.RateLimitService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Filter to apply rate limiting to specific endpoints.
 * Uses IP address to track request rates per client.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RateLimitFilter extends OncePerRequestFilter {

    static final String CLIENT_IP_HEADER = "X-Comestag-Client-IP";
    static final String PROXY_SECRET_HEADER = "X-Comestag-Proxy-Secret";

    private final RateLimitService rateLimitService;
    private final ObjectMapper objectMapper;

    @Value("${app.proxy.shared-secret:}")
    private String proxySharedSecret;

    @Override
    protected void doFilterInternal(HttpServletRequest request, 
                                    HttpServletResponse response, 
                                    FilterChain filterChain) throws ServletException, IOException {
        
        String requestUri = request.getRequestURI();
        String ipAddress = getClientIpAddress(request);

        boolean allowed = true;
        String limitType = "";

        // Apply rate limiting based on endpoint (Stripe webhooks are HMAC-verified and may burst)
        if (requestUri.equals("/v1/billing/webhook")) {
            filterChain.doFilter(request, response);
            return;
        }
        if (requestUri.contains("/v1/auth/login")) {
            allowed = rateLimitService.allowLogin(ipAddress);
            limitType = "login";
        } else if (requestUri.contains("/v1/auth/register")) {
            allowed = rateLimitService.allowRegister(ipAddress);
            limitType = "registration";
        } else if (requestUri.startsWith("/v1/")) {
            allowed = rateLimitService.allowApiRequest(ipAddress);
            limitType = "API";
        }

        if (!allowed) {
            log.warn("Rate limit exceeded for {} from IP: {}, endpoint: {}", limitType, ipAddress, requestUri);
            sendRateLimitError(response, limitType);
            return;
        }

        filterChain.doFilter(request, response);
    }

    /**
     * Client IP for rate limiting. Requests relayed by our own frontend proxy carry the
     * visitor IP plus a shared secret; otherwise use X-Real-IP, which Railway's edge
     * overwrites with the connecting client's address, then the socket address.
     */
    private String getClientIpAddress(HttpServletRequest request) {
        String relayedIp = request.getHeader(CLIENT_IP_HEADER);
        if (relayedIp != null && !relayedIp.isBlank() && isTrustedProxy(request)) {
            return relayedIp.trim();
        }

        String xRealIp = request.getHeader("X-Real-IP");
        if (xRealIp != null && !xRealIp.isBlank()) {
            return xRealIp.trim();
        }

        return request.getRemoteAddr();
    }

    private boolean isTrustedProxy(HttpServletRequest request) {
        String presented = request.getHeader(PROXY_SECRET_HEADER);
        return proxySharedSecret != null && !proxySharedSecret.isBlank() && presented != null
                && MessageDigest.isEqual(
                        proxySharedSecret.getBytes(StandardCharsets.UTF_8),
                        presented.getBytes(StandardCharsets.UTF_8));
    }

    /**
     * Send rate limit error response
     */
    private void sendRateLimitError(HttpServletResponse response, String limitType) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);

        ApiResponse<?> apiResponse = ApiResponse.builder()
            .statusCode(HttpStatus.TOO_MANY_REQUESTS.value())
            .message("Rate limit exceeded for " + limitType + ". Please try again later.")
            .build();

        response.getWriter().write(objectMapper.writeValueAsString(apiResponse));
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        // Don't apply rate limiting to static resources and swagger
        return path.startsWith("/_next/") || 
               path.startsWith("/static/") ||
               path.startsWith("/swagger-ui") ||
               path.startsWith("/v3/api-docs");
    }
}
