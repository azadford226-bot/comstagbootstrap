package com.hivecontrolsolutions.comestag.entrypoint.web.message;

import com.hivecontrolsolutions.comestag.core.application.entity.PageResult;
import com.hivecontrolsolutions.comestag.core.application.usecase.message.ListMessagesUseCase;
import com.hivecontrolsolutions.comestag.core.domain.model.ConversationDm;
import com.hivecontrolsolutions.comestag.core.domain.model.MessageDm;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import com.hivecontrolsolutions.comestag.core.domain.port.ConversationPort;
import com.hivecontrolsolutions.comestag.entrypoint.entity.message.MessageResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ListMessagesProcessorTest {

    @Mock private ListMessagesUseCase useCase;
    @Mock private AccountPort accountPort;
    @Mock private ConversationPort conversationPort;

    @InjectMocks
    private ListMessagesProcessor processor;

    @Test
    void listMessages_asParticipant_returnsOk() {
        UUID currentUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        UUID convId = UUID.randomUUID();

        ConversationDm conversation = ConversationDm.builder()
                .id(convId)
                .participant1Id(currentUserId)
                .participant2Id(otherUserId)
                .build();

        MessageDm msg = MessageDm.builder()
                .id(UUID.randomUUID())
                .conversationId(convId)
                .senderId(otherUserId)
                .content("Hello")
                .createdAt(Instant.now())
                .read(false)
                .build();

        when(conversationPort.findById(convId)).thenReturn(Optional.of(conversation));
        when(useCase.execute(any())).thenReturn(new PageImpl<>(List.of(msg)));

        ResponseEntity<PageResult<MessageResponse>> response = processor.listMessages(currentUserId, convId, 0, 50);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(1, response.getBody().getItems().size());
        assertEquals("Hello", response.getBody().getItems().get(0).content());
    }

    @Test
    void listMessages_asNonParticipant_returnsForbidden() {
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

        ResponseEntity<PageResult<MessageResponse>> response = processor.listMessages(currentUserId, convId, 0, 50);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
    }

    @Test
    void listMessages_conversationNotFound_returnsNotFound() {
        UUID currentUserId = UUID.randomUUID();
        UUID convId = UUID.randomUUID();

        when(conversationPort.findById(convId)).thenReturn(Optional.empty());

        ResponseEntity<PageResult<MessageResponse>> response = processor.listMessages(currentUserId, convId, 0, 50);

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
    }
}
