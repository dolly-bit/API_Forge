package com.apiforge.apikey;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ApiKeyRepository extends JpaRepository<ApiKey, UUID> {
    List<ApiKey> findAllByApplicationIdOrderByCreatedAtDesc(UUID applicationId);
    Optional<ApiKey> findByIdAndApplicationId(UUID id, UUID applicationId);
    Optional<ApiKey> findByKeyHashAndStatus(String keyHash, ApiKeyStatus status);

    /**
     * Bounded last-used write: update only when no timestamp exists or the
     * previous write is older than the configured reporting interval.
     */
    @Modifying
    @Query("""
            update ApiKey apiKey
               set apiKey.lastUsedAt = :usedAt
             where apiKey.id = :id
               and (apiKey.lastUsedAt is null or apiKey.lastUsedAt < :cutoff)
            """)
    int touchLastUsedAtIfOlderThan(@Param("id") UUID id,
                                   @Param("usedAt") Instant usedAt,
                                   @Param("cutoff") Instant cutoff);
}
