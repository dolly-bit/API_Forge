package com.apiforge.usage;

import java.time.LocalDate;
import java.util.UUID;

public record QuotaReservation(
        boolean allowed,
        long limit,
        long remaining,
        LocalDate resetsOn,
        UUID eventId) {
}
