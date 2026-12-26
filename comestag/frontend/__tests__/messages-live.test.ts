import { describe, it, expect, vi, beforeEach } from "vitest";
import { connectMessageStreamAuthenticated } from "@/lib/api/messages";
import { getPresenceStatus } from "@/lib/api/presence";
import { setAccessToken } from "@/lib/secure-storage";

describe("Live Messaging & Presence Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  describe("getPresenceStatus", () => {
    it("returns empty map when user list is empty", async () => {
      const res = await getPresenceStatus([]);
      expect(res).toEqual({});
    });
  });

  describe("connectMessageStreamAuthenticated", () => {
    it("returns null when not authenticated (no access token)", () => {
      const onMessage = vi.fn();
      const controller = connectMessageStreamAuthenticated({ onMessage });
      expect(controller).toBeNull();
      expect(onMessage).not.toHaveBeenCalled();
    });

    it("parses incoming SSE events (new_message, typing, conversation_read, message_pinned)", async () => {
      setAccessToken("fake-test-jwt-token");

      const ssePayload = [
        "event: connected\ndata: ok\n\n",
        'event: new_message\ndata: {"conversationId":"conv-123","message":{"id":"msg-1","conversationId":"conv-123","senderId":"user-2","senderName":"Partner Org","content":"Live stream test!","timestamp":"2026-11-22T20:00:00Z","read":false}}\n\n',
        'event: typing\ndata: {"conversationId":"conv-123","userId":"user-2","typing":true}\n\n',
        'event: conversation_read\ndata: {"conversationId":"conv-123","readBy":"user-2","readAt":"2026-11-22T20:01:00Z"}\n\n',
        'event: message_pinned\ndata: {"conversationId":"conv-123","messageId":"msg-1","pinned":true,"pinnedBy":"user-2"}\n\n',
      ].join("");

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload));
          controller.close();
        },
      });

      const mockResponse = {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/event-stream" }),
        body: stream,
      };

      global.fetch = vi.fn().mockResolvedValue(mockResponse);

      const onMessage = vi.fn();
      const onTyping = vi.fn();
      const onRead = vi.fn();
      const onPin = vi.fn();
      const onStatusChange = vi.fn();

      const controller = connectMessageStreamAuthenticated({
        onMessage,
        onTyping,
        onRead,
        onPin,
        onStatusChange,
      });

      expect(controller).not.toBeNull();

      // Allow microtasks to process the stream
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "msg-1",
          conversationId: "conv-123",
          senderId: "user-2",
          senderName: "Partner Org",
          content: "Live stream test!",
        }),
        "conv-123"
      );

      expect(onTyping).toHaveBeenCalledWith("conv-123", "user-2", true);
      expect(onRead).toHaveBeenCalledWith("conv-123", "user-2", "2026-11-22T20:01:00Z");
      expect(onPin).toHaveBeenCalledWith("conv-123", "msg-1", true, "user-2");
      expect(onStatusChange).toHaveBeenCalledWith("connected");

      controller?.abort();
    });

    it("parses the compact field format Spring's SseEmitter sends (no space after colon)", async () => {
      setAccessToken("fake-test-jwt-token");
      const ssePayload =
        "event:connected\ndata:ok\n\nevent:heartbeat\ndata:ping\n\n" +
        'event:new_message\ndata:{"conversationId":"c9","message":{"id":"m9","conversationId":"c9","senderId":"u9","content":"Spring format"}}\n\n';
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(ssePayload));
          controller.close();
        },
      });
      global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, body: stream });
      const onMessage = vi.fn();

      const controller = connectMessageStreamAuthenticated({ onMessage });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({ id: "m9", content: "Spring format" }),
        "c9"
      );
      controller?.abort();
    });

    it("resyncs after a dropped stream and stops reconnecting once signed out", async () => {
      setAccessToken("fake-test-jwt-token");
      const closedStream = () =>
        new ReadableStream({ start: (c) => c.close() });
      const fetchMock = vi.fn().mockImplementation(async () => ({ ok: true, status: 200, body: closedStream() }));
      global.fetch = fetchMock;
      const onReconnected = vi.fn();

      const controller = connectMessageStreamAuthenticated({ onMessage: vi.fn(), onReconnected });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      expect(onReconnected).toHaveBeenCalledTimes(1);

      sessionStorage.clear();
      localStorage.clear();
      const callsBeforeSignOut = fetchMock.mock.calls.length;
      await new Promise((resolve) => setTimeout(resolve, 1700));
      expect(fetchMock.mock.calls.length).toBe(callsBeforeSignOut);
      controller?.abort();
    });

    it("supports legacy two-argument signature (onMessage, onError)", async () => {
      setAccessToken("fake-test-jwt-token");

      const ssePayload = 'event: new_message\ndata: {"conversationId":"c1","message":{"id":"m1","content":"Legacy test","senderId":"u1"}}\n\n';
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload));
          controller.close();
        },
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/event-stream" }),
        body: stream,
      });

      const onMessage = vi.fn();
      const onError = vi.fn();

      const controller = connectMessageStreamAuthenticated(onMessage, onError);
      expect(controller).not.toBeNull();

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({ id: "m1", content: "Legacy test" }),
        "c1"
      );

      controller?.abort();
    });
  });
});
