package com.hivecontrolsolutions.comestag.entrypoint.web.presence;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.stream.message.MessageSseRegistry;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.UserPresenceEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.UserPresenceRepository;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/presence")
public class PresenceProcessor {

    private final UserPresenceRepository presenceRepository;
    private final ConversationPort conversationPort;
    private final MessageSseRegistry messageSseRegistry;

    @PreAuthorize("hasAnyRole('CONSUMER','ORG') and hasAuthority('Profile_ACTIVE')")
    @PostMapping("/heartbeat")
    @Transactional
    @Operation(summary = "Heartbeat", description = "Upsert online presence for the current user")
    public ResponseEntity<Void> heartbeat(@CurrentUserId UUID currentUserId) {
        presenceRepository.findById(currentUserId).ifPresentOrElse(
                p -> presenceRepository.heartbeat(currentUserId, Instant.now()),
                () -> {
                    UserPresenceEntity entity = UserPresenceEntity.builder()
                            .accountId(currentUserId)
                            .lastSeen(Instant.now())
                            .online(true)
                            .build();
                    presenceRepository.save(entity);
                }
        );
        return ResponseEntity.ok().build();
    }

    @PreAuthorize("hasAnyRole('CONSUMER','ORG') and hasAuthority('Profile_ACTIVE')")
    @PostMapping("/typing")
    @Operation(summary = "Typing indicator", description = "Notify typing status via real-time SSE stream")
    public ResponseEntity<Void> typing(
            @CurrentUserId UUID currentUserId,
            @RequestBody Map<String, Object> body) {
        if (body != null && body.containsKey("conversationId")) {
            try {
                UUID conversationId = UUID.fromString(String.valueOf(body.get("conversationId")));
                boolean isTyping = Boolean.parseBoolean(String.valueOf(body.get("typing")));
                conversationPort.findById(conversationId).ifPresent(c -> {
                    if (c.getParticipant1Id().equals(currentUserId) || c.getParticipant2Id().equals(currentUserId)) {
                        UUID recipientId = c.getParticipant1Id().equals(currentUserId)
                                ? c.getParticipant2Id()
                                : c.getParticipant1Id();
                        Map<String, Object> eventData = Map.of(
                                "conversationId", conversationId.toString(),
                                "userId", currentUserId.toString(),
                                "typing", isTyping
                        );
                        messageSseRegistry.emit(recipientId, "typing", eventData);
                    }
                });
            } catch (Exception ignored) {
            }
        }
        return ResponseEntity.ok().build();
    }

    @PreAuthorize("hasAnyRole('CONSUMER','ORG') and hasAuthority('Profile_ACTIVE')")
    @GetMapping("/status")
    @Operation(summary = "Bulk presence check", description = "Check online status for a list of user IDs")
    public ResponseEntity<Map<UUID, Map<String, Object>>> getStatus(@RequestParam List<UUID> ids) {
        var presences = presenceRepository.findByAccountIdIn(ids);
        var presenceMap = presences.stream().collect(Collectors.toMap(
                UserPresenceEntity::getAccountId,
                p -> p
        ));
        Instant activeThreshold = Instant.now().minusSeconds(120);
        Map<UUID, Map<String, Object>> result = new HashMap<>();
        for (UUID id : ids) {
            boolean isConnected = messageSseRegistry.isConnected(id);
            var p = presenceMap.get(id);
            boolean isOnline = isConnected || (p != null && p.isOnline() && p.getLastSeen() != null && p.getLastSeen().isAfter(activeThreshold));
            String lastSeen = p != null && p.getLastSeen() != null ? p.getLastSeen().toString() : "";
            result.put(id, Map.of(
                    "online", isOnline,
                    "lastSeen", lastSeen
            ));
        }
        return ResponseEntity.ok(result);
    }
}
