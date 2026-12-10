package com.hivecontrolsolutions.comestag.entrypoint.web.message;

import com.hivecontrolsolutions.comestag.core.application.usecase.message.ListConversationsUseCase;
import com.hivecontrolsolutions.comestag.core.domain.model.AccountDm;
import com.hivecontrolsolutions.comestag.core.domain.model.ConversationDm;
import com.hivecontrolsolutions.comestag.core.domain.model.MessageDm;
import com.hivecontrolsolutions.comestag.core.domain.model.enums.AccountType;
import com.hivecontrolsolutions.comestag.core.domain.port.AccountPort;
import com.hivecontrolsolutions.comestag.core.domain.port.MessagePort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ListConversationsProcessorTest {

    @Mock private ListConversationsUseCase useCase;
    @Mock private AccountPort accountPort;
    @Mock private MessagePort messagePort;

    @InjectMocks
    private ListConversationsProcessor processor;

    @Test
    void listConversations_includesLastMessagePreview() {
        UUID me = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        UUID lastMessageId = UUID.randomUUID();
        Instant sentAt = Instant.parse("2026-12-01T10:00:00Z");
        ConversationDm conversation = ConversationDm.builder()
                .id(UUID.randomUUID()).participant1Id(me).participant2Id(other).lastMessageId(lastMessageId).build();

        when(useCase.execute(any())).thenReturn(new PageImpl<>(List.of(conversation)));
        when(accountPort.getById(other)).thenReturn(Optional.of(
                AccountDm.builder().id(other).displayName("Partner").type(AccountType.ORG).build()));
        when(messagePort.findById(lastMessageId)).thenReturn(Optional.of(MessageDm.builder()
                .id(lastMessageId).senderId(other).content("See you Monday").createdAt(sentAt).build()));

        var item = processor.listConversations(me, null, 0, 50).getBody().getItems().getFirst();

        assertThat(item.lastMessage()).isEqualTo("See you Monday");
        assertThat(item.lastMessageSenderId()).isEqualTo(other);
        assertThat(item.lastMessageTime()).isEqualTo(sentAt);
    }
}
