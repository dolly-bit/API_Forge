package com.apiforge.subscription;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface SubscriptionRepository extends JpaRepository<Subscription, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select s from Subscription s
            where s.applicationId = :applicationId and s.status = :status
            """)
    Optional<Subscription> findActiveForUpdate(
            @Param("applicationId") UUID applicationId,
            @Param("status") SubscriptionStatus status);

    Optional<Subscription> findByApplicationIdAndStatus(
            UUID applicationId, SubscriptionStatus status);
}
