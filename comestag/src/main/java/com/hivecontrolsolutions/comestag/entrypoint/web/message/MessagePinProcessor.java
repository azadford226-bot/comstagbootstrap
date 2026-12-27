package com.hivecontrolsolutions.comestag.entrypoint.web.message;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.stream.message.MessageSseRegistry;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.MessageRepository;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/messages")
public class MessagePinProcessor {

    private final MessageRepository messageRepository;
    private final ConversationPort conversationPort;
    private final MessageSseRegistry messageSseRegistry;

    @PreAuthorize("hasAnyRole('CONSUMER','ORG') and hasAuthority('Profile_ACTIVE')")
    @PutMapping("/{messageId}/pin")
    @Transactional
    @Operation(summary = "Pin a message", description = "Pin a message in a conversation")
    public ResponseEntity<Void> pin(
            @CurrentUserId UUID currentUserId,
            @PathVariable UUID messageId) {
        var entity = messageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found"));
        var conversation = conversationPort.findById(entity.getConversationId()).orElse(null);
        if (conversation == null || (!conversation.getParticipant1Id().equals(currentUserId) && !conversation.getParticipant2Id().equals(currentUserId))) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.FORBIDDEN).build();
        }
        entity.setPinned(true);
        entity.setPinnedAt(Instant.now());
        entity.setPinnedBy(currentUserId);
        messageRepository.save(entity);

        emitPinEvent(entity.getConversationId(), messageId, true, currentUserId);

        return ResponseEntity.ok().build();
    }

    @PreAuthorize("hasAnyRole('CONSUMER','ORG') and hasAuthority('Profile_ACTIVE')")
    @PutMapping("/{messageId}/unpin")
    @Transactional
    @Operation(summary = "Unpin a message", description = "Unpin a message in a conversation")
    public ResponseEntity<Void> unpin(
            @CurrentUserId UUID currentUserId,
            @PathVariable UUID messageId) {
        var entity = messageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found"));
        var conversation = conversationPort.findById(entity.getConversationId()).orElse(null);
        if (conversation == null || (!conversation.getParticipant1Id().equals(currentUserId) && !conversation.getParticipant2Id().equals(currentUserId))) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.FORBIDDEN).build();
        }
        entity.setPinned(false);
        entity.setPinnedAt(null);
        entity.setPinnedBy(null);
        messageRepository.save(entity);

        emitPinEvent(entity.getConversationId(), messageId, false, currentUserId);

        return ResponseEntity.ok().build();
    }

    private void emitPinEvent(UUID conversationId, UUID messageId, boolean pinned, UUID currentUserId) {
        try {
            conversationPort.findById(conversationId).ifPresent(c -> {
                Map<String, Object> eventData = Map.of(
                        "conversationId", conversationId.toString(),
                        "messageId", messageId.toString(),
                        "pinned", pinned,
                        "pinnedBy", currentUserId.toString()
                );
                String eventName = pinned ? "message_pinned" : "message_unpinned";
                messageSseRegistry.emit(c.getParticipant1Id(), eventName, eventData);
                messageSseRegistry.emit(c.getParticipant2Id(), eventName, eventData);
            });
        } catch (Exception ignored) {
        }
    }
}
