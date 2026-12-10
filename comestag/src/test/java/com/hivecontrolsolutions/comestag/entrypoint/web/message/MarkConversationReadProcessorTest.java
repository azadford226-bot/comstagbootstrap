package com.hivecontrolsolutions.comestag.entrypoint.web.message;

import com.hivecontrolsolutions.comestag.core.application.usecase.message.MarkConversationReadUseCase;
import com.hivecontrolsolutions.comestag.core.domain.model.ConversationDm;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.stream.message.MessageSseRegistry;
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
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MarkConversationReadProcessorTest {

    @Mock private MarkConversationReadUseCase useCase;
    @Mock private ConversationPort conversationPort;
    @Mock private MessageSseRegistry messageSseRegistry;

    @InjectMocks
    private MarkConversationReadProcessor processor;

    @Test
    void markAsRead_asParticipant_succeedsAndEmitsSse() {
        UUID currentUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        UUID convId = UUID.randomUUID();

        ConversationDm conversation = ConversationDm.builder()
                .id(convId)
                .participant1Id(currentUserId)
                .participant2Id(otherUserId)
                .build();

        when(conversationPort.findById(convId)).thenReturn(Optional.of(conversation));

        ResponseEntity<?> response = processor.markAsRead(currentUserId, convId);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(useCase).execute(new MarkConversationReadUseCase.Input(convId, currentUserId));
        verify(messageSseRegistry).emit(eq(otherUserId), eq("conversation_read"), any());
    }

    @Test
    void markAsRead_asNonParticipant_returnsForbidden() {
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

        ResponseEntity<?> response = processor.markAsRead(currentUserId, convId);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        verifyNoInteractions(useCase);
        verifyNoInteractions(messageSseRegistry);
    }

    @Test
    void markAsRead_conversationNotFound_returnsNotFound() {
        UUID currentUserId = UUID.randomUUID();
        UUID convId = UUID.randomUUID();

        when(conversationPort.findById(convId)).thenReturn(Optional.empty());

        ResponseEntity<?> response = processor.markAsRead(currentUserId, convId);

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        verifyNoInteractions(useCase);
    }
}
