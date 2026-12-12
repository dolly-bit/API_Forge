package com.apiforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RoutingManagementIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>("postgres:16-alpine");

    @Container
    static final GenericContainer<?> REDIS =
            new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
                    .withExposedPorts(6379);

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        // Flyway has an explicit URL, so override it separately for Testcontainers.
        registry.add("spring.flyway.url", POSTGRES::getJdbcUrl);
        registry.add("spring.flyway.user", POSTGRES::getUsername);
        registry.add("spring.flyway.password", POSTGRES::getPassword);
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
        registry.add("security.jwt.secret",
                () -> "integration-test-secret-with-at-least-32-bytes");
        registry.add("apiforge.gateway.allowed-hosts", () -> "api.example.com");
        registry.add("management.health.redis.enabled", () -> "false");
        registry.add("spring.data.redis.repositories.enabled", () -> "false");
    }

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @LocalServerPort
    private int port;

    @Test
    void ownerCanManageAllowlistedUpstreamsAndMethodAwareRoutes() {
        String ownerToken = registerAndGetToken("owner");
        String otherToken = registerAndGetToken("other");

        ResponseEntity<JsonNode> application = post("/api/v1/applications",
                Map.of("name", "Gateway App"), ownerToken);
        assertEquals(HttpStatus.CREATED, application.getStatusCode());
        String applicationId = application.getBody().get("id").asText();

        ResponseEntity<JsonNode> plans = get("/api/v1/plans", ownerToken);
        assertEquals(HttpStatus.OK, plans.getStatusCode());
        assertTrue(plans.getBody().isArray());
        assertTrue(plans.getBody().size() >= 3);

        ResponseEntity<JsonNode> subscription = get(
                "/api/v1/applications/" + applicationId + "/subscription", ownerToken);
        assertEquals(HttpStatus.OK, subscription.getStatusCode());
        assertEquals("FREE", subscription.getBody().get("planCode").asText());
        assertEquals(10000, subscription.getBody().get("monthlyRequestLimit").asLong());

        ResponseEntity<JsonNode> usage = get(
                "/api/v1/applications/" + applicationId + "/usage", ownerToken);
        assertEquals(HttpStatus.OK, usage.getStatusCode());
        assertEquals(0, usage.getBody().get("consumed").asLong());
        assertEquals(10000, usage.getBody().get("remaining").asLong());

        ResponseEntity<JsonNode> otherOwnerSubscription = get(
                "/api/v1/applications/" + applicationId + "/subscription", otherToken);
        assertEquals(HttpStatus.NOT_FOUND, otherOwnerSubscription.getStatusCode());

        String adminPath = "/api/v1/admin/applications/" + applicationId + "/subscription/plan";
        ResponseEntity<JsonNode> forbiddenPlanChange = exchange(
                adminPath, HttpMethod.PUT, Map.of("planCode", "PRO"), ownerToken);
        assertEquals(HttpStatus.FORBIDDEN, forbiddenPlanChange.getStatusCode());

        String adminToken = registerAdminAndGetToken();
        ResponseEntity<JsonNode> planChange = exchange(
                adminPath, HttpMethod.PUT, Map.of("planCode", "PRO"), adminToken);
        assertEquals(HttpStatus.OK, planChange.getStatusCode());

        subscription = get("/api/v1/applications/" + applicationId + "/subscription", ownerToken);
        assertEquals("PRO", subscription.getBody().get("planCode").asText());
        assertEquals(100000, subscription.getBody().get("monthlyRequestLimit").asLong());

        usage = get("/api/v1/applications/" + applicationId + "/usage", ownerToken);
        assertEquals(100000, usage.getBody().get("remaining").asLong());

        ResponseEntity<JsonNode> upstream = post(
                "/api/v1/applications/" + applicationId + "/upstreams",
                Map.of("name", "Orders API", "baseUrl", "https://api.example.com/v1"), ownerToken);
        assertEquals(HttpStatus.CREATED, upstream.getStatusCode());
        String upstreamId = upstream.getBody().get("id").asText();
        assertEquals("https://api.example.com/v1", upstream.getBody().get("baseUrl").asText());

        ResponseEntity<JsonNode> route = post(
                routesPath(applicationId, upstreamId),
                Map.of("routeKey", "Orders", "httpMethod", "GET",
                        "upstreamPathPrefix", "/orders"), ownerToken);
        assertEquals(HttpStatus.CREATED, route.getStatusCode());
        assertEquals("orders", route.getBody().get("routeKey").asText());
        assertEquals("GET", route.getBody().get("httpMethod").asText());
        assertEquals("/orders", route.getBody().get("upstreamPathPrefix").asText());

        for (String unsafePrefix : new String[]{
                "/orders/../admin",
                "/orders/%2e%2e/admin",
                "/orders/%2Fadmin",
                "/orders/%252e%252e/admin",
                "/orders/."
        }) {
            ResponseEntity<JsonNode> rejectedPrefix = post(
                    routesPath(applicationId, upstreamId),
                    Map.of("routeKey", "unsafe-" + UUID.randomUUID().toString().substring(0, 8),
                            "httpMethod", "GET", "upstreamPathPrefix", unsafePrefix), ownerToken);
            assertEquals(HttpStatus.BAD_REQUEST, rejectedPrefix.getStatusCode(),
                    "Expected unsafe prefix to be rejected: " + unsafePrefix);
        }

        ResponseEntity<JsonNode> sameKeyDifferentMethod = post(
                routesPath(applicationId, upstreamId),
                Map.of("routeKey", "orders", "httpMethod", "POST"), ownerToken);
        assertEquals(HttpStatus.CREATED, sameKeyDifferentMethod.getStatusCode());

        ResponseEntity<JsonNode> duplicate = post(
                routesPath(applicationId, upstreamId),
                Map.of("routeKey", "orders", "httpMethod", "GET"), ownerToken);
        assertEquals(HttpStatus.CONFLICT, duplicate.getStatusCode());

        ResponseEntity<JsonNode> otherOwner = get(
                "/api/v1/applications/" + applicationId + "/upstreams", otherToken);
        assertEquals(HttpStatus.NOT_FOUND, otherOwner.getStatusCode());

        ResponseEntity<JsonNode> disallowedHost = post(
                "/api/v1/applications/" + applicationId + "/upstreams",
                Map.of("name", "Untrusted API", "baseUrl", "https://not-allowed.example.net"), ownerToken);
        assertEquals(HttpStatus.BAD_REQUEST, disallowedHost.getStatusCode());

        ResponseEntity<JsonNode> insecureUrl = post(
                "/api/v1/applications/" + applicationId + "/upstreams",
                Map.of("name", "Insecure API", "baseUrl", "http://api.example.com"), ownerToken);
        assertEquals(HttpStatus.BAD_REQUEST, insecureUrl.getStatusCode());

        ResponseEntity<JsonNode> disabled = exchange(
                "/api/v1/applications/" + applicationId + "/upstreams/" + upstreamId + "/status",
                HttpMethod.PATCH, Map.of("status", "DISABLED"), ownerToken);
        assertEquals(HttpStatus.OK, disabled.getStatusCode());
        assertEquals("DISABLED", disabled.getBody().get("status").asText());

        ResponseEntity<JsonNode> routeOnDisabledUpstream = post(
                routesPath(applicationId, upstreamId),
                Map.of("routeKey", "billing", "httpMethod", "POST"), ownerToken);
        assertEquals(HttpStatus.CONFLICT, routeOnDisabledUpstream.getStatusCode());

        ResponseEntity<JsonNode> anonymous = get(
                "/api/v1/applications/" + applicationId + "/upstreams", null);
        assertEquals(HttpStatus.UNAUTHORIZED, anonymous.getStatusCode());
        assertTrue(route.getBody().has("id"));
        assertFalse(route.getBody().has("apiKey"));
    }

    private String registerAndGetToken(String label) {
        ResponseEntity<JsonNode> response = post("/api/v1/auth/register",
                Map.of("email", label + "-" + UUID.randomUUID() + "@example.com",
                        "displayName", label, "password", "Integration!Test2026"), null);
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        return response.getBody().get("accessToken").asText();
    }

    private String registerAdminAndGetToken() {
        String email = "admin-" + UUID.randomUUID() + "@example.com";
        String password = "Integration!Admin2026";
        ResponseEntity<JsonNode> registration = post("/api/v1/auth/register",
                Map.of("email", email, "displayName", "Integration Admin",
                        "password", password), null);
        assertEquals(HttpStatus.CREATED, registration.getStatusCode());
        jdbc.update("UPDATE platform_users SET role = 'ADMIN' WHERE email = ?", email);
        ResponseEntity<JsonNode> login = post("/api/v1/auth/login",
                Map.of("email", email, "password", password), null);
        assertEquals(HttpStatus.OK, login.getStatusCode());
        return login.getBody().get("accessToken").asText();
    }

    private String routesPath(String applicationId, String upstreamId) {
        return "/api/v1/applications/" + applicationId + "/upstreams/"
                + upstreamId + "/routes";
    }

    private ResponseEntity<JsonNode> post(String path, Object body, String token) {
        return exchange(path, HttpMethod.POST, body, token);
    }

    private ResponseEntity<JsonNode> get(String path, String token) {
        return exchange(path, HttpMethod.GET, null, token);
    }

    private ResponseEntity<JsonNode> exchange(
            String path, HttpMethod method, Object body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) headers.setBearerAuth(token);
        return rest.exchange("http://localhost:" + port + path, method,
                new HttpEntity<>(body, headers), JsonNode.class);
    }
}
