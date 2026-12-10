package com.hivecontrolsolutions.comestag.entrypoint.web.message;

import com.hivecontrolsolutions.comestag.core.domain.model.ConversationDm;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.stream.message.MessageSseRegistry;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.entity.MessageEntity;
import com.hivecontrolsolutions.comestag.infrastructure.persistence.repo.MessageRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MessagePinProcessorTest {

    @Mock private MessageRepository messageRepository;
    @Mock private ConversationPort conversationPort;
    @Mock private MessageSseRegistry messageSseRegistry;

    @InjectMocks
    private MessagePinProcessor processor;

    @Test
    void pin_asParticipant_succeedsAndEmitsSseToBoth() {
        UUID currentUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        UUID convId = UUID.randomUUID();
        UUID msgId = UUID.randomUUID();

        MessageEntity entity = MessageEntity.builder()
                .id(msgId)
                .conversationId(convId)
                .senderId(otherUserId)
                .content("Important notice")
                .build();

        ConversationDm conversation = ConversationDm.builder()
                .id(convId)
                .participant1Id(currentUserId)
                .participant2Id(otherUserId)
                .build();

        when(messageRepository.findById(msgId)).thenReturn(Optional.of(entity));
        when(conversationPort.findById(convId)).thenReturn(Optional.of(conversation));

        ResponseEntity<Void> response = processor.pin(currentUserId, msgId);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(messageRepository).save(entity);
        verify(messageSseRegistry).emit(eq(currentUserId), eq("message_pinned"), any());
        verify(messageSseRegistry).emit(eq(otherUserId), eq("message_pinned"), any());
    }

    @Test
    void pin_asNonParticipant_returnsForbidden() {
        UUID currentUserId = UUID.randomUUID();
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        UUID convId = UUID.randomUUID();
        UUID msgId = UUID.randomUUID();

        MessageEntity entity = MessageEntity.builder()
                .id(msgId)
                .conversationId(convId)
                .senderId(userA)
                .content("Secret")
                .build();

        ConversationDm conversation = ConversationDm.builder()
                .id(convId)
                .participant1Id(userA)
                .participant2Id(userB)
                .build();

        when(messageRepository.findById(msgId)).thenReturn(Optional.of(entity));
        when(conversationPort.findById(convId)).thenReturn(Optional.of(conversation));

        ResponseEntity<Void> response = processor.pin(currentUserId, msgId);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        verify(messageRepository, never()).save(any());
        verifyNoInteractions(messageSseRegistry);
    }
}
