package com.apiforge.usage;

import java.time.LocalDate;

public record UsageSummary(
        long consumed,
        long limit,
        long remaining,
        LocalDate periodStart,
        LocalDate resetsOn) {
}
