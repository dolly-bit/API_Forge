package com.apiforge.auth;

/**
 * Result of an authentication endpoint rate-limit check.
 */
public record AuthRateLimitDecision(
        boolean allowed,
        long limit,
        long remaining,
        long resetAfterSeconds) {
}
