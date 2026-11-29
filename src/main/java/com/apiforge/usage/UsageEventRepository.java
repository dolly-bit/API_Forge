package com.apiforge.usage;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface UsageEventRepository extends JpaRepository<UsageEvent, UUID> {
    Page<UsageEvent> findAllByApplicationIdOrderByRequestedAtDescIdDesc(
            UUID applicationId, Pageable pageable);
}
