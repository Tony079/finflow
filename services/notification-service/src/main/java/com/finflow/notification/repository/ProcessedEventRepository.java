package com.finflow.notification.repository;

import com.finflow.notification.entity.ProcessedEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.UUID;

public interface ProcessedEventRepository
        extends JpaRepository<ProcessedEvent, UUID> {

    /**
     * Claims an event. If another transaction holds an uncommitted claim on the
     * same id, PostgreSQL blocks here until that transaction ends: it returns 0
     * if the other one committed and 1 if it rolled back.
     *
     * @return 1 if the event was claimed, 0 if it has already been processed
     */
    @Modifying
    @Query(value = """
            INSERT INTO processed_events (event_id, event_type, processed_at)
            VALUES (:eventId, :eventType, :processedAt)
            ON CONFLICT (event_id) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(
            @Param("eventId") UUID eventId,
            @Param("eventType") String eventType,
            @Param("processedAt") Instant processedAt
    );
}
