package com.apiforge.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockFilterChain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthRateLimitFilterTest {

    private final AuthRateLimiter limiter = mock(AuthRateLimiter.class);
    private final AuthRateLimitFilter filter =
            new AuthRateLimitFilter(limiter, new ObjectMapper().findAndRegisterModules());

    @Test
    void allowedAuthenticationRequestContinuesThroughChain() throws Exception {
        when(limiter.check("203.0.113.10"))
                .thenReturn(new AuthRateLimitDecision(true, 10, 9, 60));
        MockHttpServletRequest request = request("/api/v1/auth/login", "203.0.113.10");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(200, response.getStatus());
        assertTrue(chain.getRequest() != null);
        verify(limiter).check("203.0.113.10");
    }

    @Test
    void exhaustedAuthenticationRequestReturns429AndRetryAfter() throws Exception {
        when(limiter.check("203.0.113.11"))
                .thenReturn(new AuthRateLimitDecision(false, 10, 0, 27));
        MockHttpServletRequest request = request("/api/v1/auth/register", "203.0.113.11");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertEquals(429, response.getStatus());
        assertEquals("27", response.getHeader("Retry-After"));
        assertTrue(response.getContentAsString().contains("AUTH_RATE_LIMITED"));
    }

    @Test
    void redisFailureFailsClosedWith503() throws Exception {
        when(limiter.check("203.0.113.12"))
                .thenThrow(new DataAccessResourceFailureException("Redis unavailable"));
        MockHttpServletRequest request = request("/api/v1/auth/login", "203.0.113.12");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertEquals(503, response.getStatus());
        assertTrue(response.getContentAsString().contains("AUTH_RATE_LIMIT_UNAVAILABLE"));
    }

    @Test
    void unrelatedRequestsAreNotRateLimited() throws Exception {
        MockHttpServletRequest request = request("/api/v1/users/me", "203.0.113.13");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertEquals(200, response.getStatus());
        verify(limiter, org.mockito.Mockito.never()).check(org.mockito.ArgumentMatchers.anyString());
    }

    private MockHttpServletRequest request(String path, String remoteAddress) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        request.setServletPath(path);
        request.setRemoteAddr(remoteAddress);
        return request;
    }
}
