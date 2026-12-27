package com.hivecontrolsolutions.comestag.entrypoint.stream.message;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class MessageSseRegistryTest {

    private MessageSseRegistry registry;
    private UUID user1;
    private UUID user2;

    @BeforeEach
    void setUp() {
        registry = new MessageSseRegistry();
        user1 = UUID.randomUUID();
        user2 = UUID.randomUUID();
    }

    @Test
    void isConnected_returnsFalseWhenNoEmitters() {
        assertFalse(registry.isConnected(user1));
    }

    @Test
    void register_addsEmitterAndMarksConnected() {
        SseEmitter emitter = registry.register(user1);
        assertNotNull(emitter);
        assertTrue(registry.isConnected(user1));
        assertFalse(registry.isConnected(user2));
    }

    @Test
    void emit_sendsEventToRegisteredUser() {
        registry.register(user1);
        assertDoesNotThrow(() -> registry.emit(user1, "test_event", Map.of("key", "value")));
    }

    @Test
    void emit_safeWhenUserNotRegistered() {
        assertDoesNotThrow(() -> registry.emit(user2, "test_event", Map.of("key", "value")));
    }

    @Test
    void heartbeatAll_safeWithMultipleUsers() {
        registry.register(user1);
        registry.register(user2);
        assertDoesNotThrow(() -> registry.heartbeatAll());
    }
}
