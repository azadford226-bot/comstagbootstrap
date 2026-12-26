package com.hivecontrolsolutions.comestag.entrypoint.web.message;

import com.hivecontrolsolutions.comestag.base.stereotype.CurrentUserId;
import com.hivecontrolsolutions.comestag.base.stereotype.Processor;
import com.hivecontrolsolutions.comestag.core.application.usecase.message.MarkConversationReadUseCase;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.stream.message.MessageSseRegistry;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Processor
@RequiredArgsConstructor
@RequestMapping("/v1/messages/conversations")
public class MarkConversationReadProcessor {

    private final MarkConversationReadUseCase useCase;
    private final ConversationPort conversationPort;
    private final MessageSseRegistry messageSseRegistry;

    @PreAuthorize("hasAnyRole('CONSUMER','ORG') and hasAuthority('Profile_ACTIVE')")
    @PutMapping("/{conversationId}/read")
    @Operation(summary = "Mark conversation as read",
            description = "Mark all messages in a conversation as read")
    public ResponseEntity<?> markAsRead(
            @CurrentUserId UUID currentUserId,
            @PathVariable UUID conversationId) {

        var conversation = conversationPort.findById(conversationId).orElse(null);
        if (conversation == null) {
            return ResponseEntity.notFound().build();
        }
        if (!conversation.getParticipant1Id().equals(currentUserId) && !conversation.getParticipant2Id().equals(currentUserId)) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.FORBIDDEN).build();
        }

        var input = new MarkConversationReadUseCase.Input(conversationId, currentUserId);
        useCase.execute(input);

        // Emit real-time read receipt to the other participant
        try {
            UUID recipientId = conversation.getParticipant1Id().equals(currentUserId)
                    ? conversation.getParticipant2Id()
                    : conversation.getParticipant1Id();
            messageSseRegistry.emit(recipientId, "conversation_read", Map.of(
                    "conversationId", conversationId.toString(),
                    "readBy", currentUserId.toString(),
                    "readAt", Instant.now().toString()
            ));
        } catch (Exception ignored) {
        }

        return ResponseEntity.ok().build();
    }
}
