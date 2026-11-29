package com.apiforge.gateway;

/**
 * Result of an atomic distributed rate-limit check.
 *
 * @param allowed whether the request may proceed
 * @param limit maximum requests in the current window
 * @param remaining requests still available in the current window
 * @param resetAfterSeconds seconds until the current window expires
 */
public record RateLimitDecision(
        boolean allowed,
        long limit,
        long remaining,
        long resetAfterSeconds) {
}
