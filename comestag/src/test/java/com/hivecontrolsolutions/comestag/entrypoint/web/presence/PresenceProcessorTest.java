package com.hivecontrolsolutions.comestag.entrypoint.web.presence;

import com.hivecontrolsolutions.comestag.core.domain.model.ConversationDm;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.stream.message.MessageSseRegistry;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.UserPresenceEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.UserPresenceRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PresenceProcessorTest {

    @Mock private UserPresenceRepository presenceRepository;
    @Mock private ConversationPort conversationPort;
    @Mock private MessageSseRegistry messageSseRegistry;

    @InjectMocks
    private PresenceProcessor processor;

    @Test
    void typing_asParticipant_emitsSseToRecipient() {
        UUID currentUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        UUID convId = UUID.randomUUID();

        ConversationDm conversation = ConversationDm.builder()
                .id(convId)
                .participant1Id(currentUserId)
                .participant2Id(otherUserId)
                .build();

        when(conversationPort.findById(convId)).thenReturn(Optional.of(conversation));

        Map<String, Object> body = Map.of(
                "conversationId", convId.toString(),
                "typing", true
        );

        ResponseEntity<Void> response = processor.typing(currentUserId, body);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(messageSseRegistry).emit(eq(otherUserId), eq("typing"), any());
    }

    @Test
    void typing_asNonParticipant_doesNotEmitSse() {
        UUID currentUserId = UUID.randomUUID();
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        UUID convId = UUID.randomUUID();

        ConversationDm conversation = ConversationDm.builder()
                .id(convId)
                .participant1Id(userA)
                .participant2Id(userB)
                .build();

        when(conversationPort.findById(convId)).thenReturn(Optional.of(conversation));

        Map<String, Object> body = Map.of(
                "conversationId", convId.toString(),
                "typing", true
        );

        ResponseEntity<Void> response = processor.typing(currentUserId, body);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verifyNoInteractions(messageSseRegistry);
    }

    @Test
    void getStatus_returnsOnlineWhenSseConnected() {
        UUID userId = UUID.randomUUID();

        when(presenceRepository.findByAccountIdIn(List.of(userId))).thenReturn(List.of());
        when(messageSseRegistry.isConnected(userId)).thenReturn(true);

        ResponseEntity<Map<UUID, Map<String, Object>>> response = processor.getStatus(List.of(userId));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<String, Object> status = response.getBody().get(userId);
        assertTrue((Boolean) status.get("online"));
    }

    @Test
    void getStatus_returnsOnlineFromRecentHeartbeat() {
        UUID userId = UUID.randomUUID();

        UserPresenceEntity entity = UserPresenceEntity.builder()
                .accountId(userId)
                .online(true)
                .lastSeen(Instant.now())
                .build();

        when(presenceRepository.findByAccountIdIn(List.of(userId))).thenReturn(List.of(entity));
        when(messageSseRegistry.isConnected(userId)).thenReturn(false);

        ResponseEntity<Map<UUID, Map<String, Object>>> response = processor.getStatus(List.of(userId));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<String, Object> status = response.getBody().get(userId);
        assertTrue((Boolean) status.get("online"));
    }
}
