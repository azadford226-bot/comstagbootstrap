import {
  authenticatedGet,
  authenticatedPost,
  authenticatedPut,
  getApiBaseUrl,
} from "./api-client";
import { logger } from "@/lib/logger";
import { getAccessToken } from "../secure-storage";
import { isDevMode } from "../dev-auth";
import { refreshAccessToken } from "./auth";

// Message types
export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderImage?: string;
  content: string;
  timestamp: string;
  read: boolean;
  readAt?: string;
  pinned?: boolean;
  pinnedAt?: string;
  pinnedBy?: string;
}

export interface Conversation {
  id: string;
  otherUserId: string;
  otherUserName: string;
  otherUserImage?: string;
  otherUserType?: "ORGANIZATION" | "CONSUMER";
  lastMessage?: string;
  lastMessageTime?: string;
  lastMessageSenderId?: string;
  unreadCount: number;
  contextType?: string;
  contextId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationListResponse {
  content: Conversation[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export interface MessageListResponse {
  content: Message[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export interface SendMessageRequest {
  conversationId?: string; // Optional - will create new conversation if not provided
  recipientId: string;
  content: string;
}

export interface CreateConversationRequest {
  recipientId: string;
  initialMessage?: string;
}

// Message endpoints
const MESSAGE_ENDPOINTS = {
  CONVERSATIONS: "/v1/messages/conversations",
  CONVERSATION: (id: string) => `/v1/messages/conversations/${id}`,
  MESSAGES: (conversationId: string) => `/v1/messages/conversations/${conversationId}/messages`,
  SEND: "/v1/messages/send",
  MARK_READ: (conversationId: string) => `/v1/messages/conversations/${conversationId}/read`,
  STREAM: "/v1/messages/stream",
  BY_CONTEXT: "/v1/conversations/by-context",
  WITH_CONTEXT: "/v1/conversations/with-context",
  PIN: (messageId: string) => `/v1/messages/${messageId}/pin`,
  UNPIN: (messageId: string) => `/v1/messages/${messageId}/unpin`,
} as const;

// Backend returns PageResult format
interface PageResult<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

/**
 * Get list of conversations
 */
export async function getConversations(params?: {
  page?: number;
  size?: number;
  search?: string;
}): Promise<{
  success: boolean;
  data?: Conversation[];
  message?: string;
}> {
  try {
    logger.info("Fetching conversations", params);
    const queryParams = new URLSearchParams();
    if (params?.page !== undefined) queryParams.append("page", params.page.toString());
    if (params?.size !== undefined) queryParams.append("size", params.size.toString());
    if (params?.search) queryParams.append("search", params.search);

    const endpoint = `${MESSAGE_ENDPOINTS.CONVERSATIONS}${queryParams.toString() ? `?${queryParams}` : ""}`;
    const result = await authenticatedGet<PageResult<Conversation>>(endpoint);
    if (result.success && result.data) {
      return {
        success: true,
        data: result.data.items,
      };
    }
    return {
      success: false,
      message: result.message || "Failed to fetch conversations",
    };
  } catch (error) {
    logger.error("Error fetching conversations", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to fetch conversations",
    };
  }
}

/**
 * Lightweight company summary for the directory / new-message picker.
 */
export interface CompanySummary {
  id: string;
  displayName: string;
  city?: string;
  country?: string;
  profileImageId?: string;
  industry?: { id: number; name: string };
}

/**
 * Search approved organizations (company directory) for the new-message picker.
 */
export async function searchCompanies(query: string, page = 0): Promise<CompanySummary[]> {
  try {
    const queryParams = new URLSearchParams();
    if (query) queryParams.append("q", query);
    queryParams.append("page", String(page));
    const result = await authenticatedGet<PageResult<CompanySummary>>(
      `/v1/organizations?${queryParams.toString()}`
    );
    if (result.success && result.data) return result.data.items || [];
    return [];
  } catch (error) {
    logger.error("Error searching companies", error);
    return [];
  }
}

/**
 * Get a specific conversation by ID
 */
export async function getConversation(
  conversationId: string
): Promise<{
  success: boolean;
  data?: Conversation;
  message?: string;
}> {
  try {
    logger.info("Fetching conversation", { conversationId });
    return authenticatedGet<Conversation>(MESSAGE_ENDPOINTS.CONVERSATION(conversationId));
  } catch (error) {
    logger.error("Error fetching conversation", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to fetch conversation",
    };
  }
}

/**
 * Get messages for a conversation
 */
export async function getMessages(
  conversationId: string,
  params?: {
    page?: number;
    size?: number;
  }
): Promise<{
  success: boolean;
  data?: Message[];
  message?: string;
}> {
  try {
    logger.info("Fetching messages", { conversationId, params });
    const queryParams = new URLSearchParams();
    if (params?.page !== undefined) queryParams.append("page", params.page.toString());
    if (params?.size !== undefined) queryParams.append("size", params.size.toString());

    const endpoint = `${MESSAGE_ENDPOINTS.MESSAGES(conversationId)}${queryParams.toString() ? `?${queryParams}` : ""}`;
    const result = await authenticatedGet<PageResult<Message>>(endpoint);
    if (result.success && result.data) {
      const items = (result.data.items || []).map((mRaw) => {
        const m = mRaw as Message & { pinned?: boolean };
        return {
          ...m,
          pinned: Boolean(m.pinned),
        };
      });
      return {
        success: true,
        data: items,
      };
    }
    return {
      success: false,
      message: result.message || "Failed to fetch messages",
    };
  } catch (error) {
    logger.error("Error fetching messages", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to fetch messages",
    };
  }
}

/**
 * Send a message
 */
export async function sendMessage(
  data: SendMessageRequest
): Promise<{
  success: boolean;
  data?: Message;
  message?: string;
}> {
  try {
    logger.info("Sending message", { conversationId: data.conversationId, recipientId: data.recipientId });
    const result = await authenticatedPost<Message>(MESSAGE_ENDPOINTS.SEND, {
      conversationId: data.conversationId,
      recipientId: data.recipientId,
      content: data.content,
    });
    if (result.success && result.data) {
      // Map backend response to frontend format
      return {
        success: true,
        data: {
          id: result.data.id,
          conversationId: result.data.conversationId,
          senderId: result.data.senderId,
          senderName: result.data.senderName,
          content: result.data.content,
          timestamp: result.data.timestamp,
          read: result.data.read,
          readAt: result.data.readAt,
          pinned: Boolean(result.data.pinned),
        },
      };
    }
    return result;
  } catch (error) {
    logger.error("Error sending message", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to send message",
    };
  }
}

/**
 * Create a new conversation
 */
export async function createConversation(
  data: CreateConversationRequest
): Promise<{
  success: boolean;
  data?: Conversation;
  message?: string;
}> {
  try {
    logger.info("Creating conversation", { recipientId: data.recipientId });
    return authenticatedPost<Conversation>(MESSAGE_ENDPOINTS.CONVERSATIONS, data);
  } catch (error) {
    logger.error("Error creating conversation", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to create conversation",
    };
  }
}

/**
 * Mark messages in a conversation as read
 */
export async function markConversationAsRead(
  conversationId: string
): Promise<{
  success: boolean;
  message?: string;
}> {
  // Skip in dev mode
  if (isDevMode()) {
    logger.debug("🔧 [DEV MODE] Skipping mark conversation as read");
    return { success: true };
  }

  try {
    logger.info("Marking conversation as read", { conversationId });
    const response = await authenticatedPut(MESSAGE_ENDPOINTS.MARK_READ(conversationId));
    return {
      success: response.success,
      message: response.message,
    };
  } catch (error) {
    // Log as debug since this is not critical - conversation will still work
    logger.debug("Error marking conversation as read", { error: error instanceof Error ? error.message : String(error) });
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to mark conversation as read",
    };
  }
}

/**
 * Find a conversation by context (e.g. contextType=RFQ, contextId=rfqId)
 */
export async function findConversationByContext(
  contextType: string,
  contextId: string
): Promise<{
  success: boolean;
  data?: Conversation;
  message?: string;
}> {
  try {
    logger.info("Finding conversation by context", { contextType, contextId });
    const params = new URLSearchParams({ contextType, contextId });
    return authenticatedGet<Conversation>(`${MESSAGE_ENDPOINTS.BY_CONTEXT}?${params}`);
  } catch (error) {
    logger.error("Error finding conversation by context", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to find conversation",
    };
  }
}

/**
 * Create a conversation with context (returns existing if one already exists for the context)
 */
export async function createConversationWithContext(
  recipientId: string,
  contextType: string,
  contextId: string
): Promise<{
  success: boolean;
  data?: Conversation;
  message?: string;
}> {
  try {
    logger.info("Creating conversation with context", { recipientId, contextType, contextId });
    return authenticatedPost<Conversation>(MESSAGE_ENDPOINTS.WITH_CONTEXT, {
      recipientId,
      contextType,
      contextId,
    });
  } catch (error) {
    logger.error("Error creating conversation with context", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to create conversation",
    };
  }
}

export async function pinMessage(messageId: string) {
  return authenticatedPut(MESSAGE_ENDPOINTS.PIN(messageId));
}

export async function unpinMessage(messageId: string) {
  return authenticatedPut(MESSAGE_ENDPOINTS.UNPIN(messageId));
}

export interface MessageStreamCallbacks {
  onMessage: (message: Message, conversationId: string) => void;
  onTyping?: (conversationId: string, userId: string, isTyping: boolean) => void;
  onRead?: (conversationId: string, readBy: string, readAt?: string) => void;
  onPin?: (conversationId: string, messageId: string, pinned: boolean, pinnedBy?: string) => void;
  onError?: (error: Error) => void;
  onStatusChange?: (status: "connected" | "reconnecting" | "disconnected") => void;
  /** Called after the stream recovers from a drop; events sent meanwhile were missed. */
  onReconnected?: () => void;
}

/**
 * Connect to real-time message stream using authenticated fetch (for SSE with auth)
 * @param callbacksOrOnMessage Callback or callbacks object
 * @param legacyOnError Optional error callback for legacy signature
 * @returns AbortController (call .abort() to disconnect)
 */
export function connectMessageStreamAuthenticated(
  callbacksOrOnMessage:
    | MessageStreamCallbacks
    | ((message: Message, conversationId: string) => void),
  legacyOnError?: (error: Error) => void
): AbortController | null {
  // In dev mode, return null (no real-time connection)
  if (isDevMode()) {
    logger.info("🔧 [DEV MODE] Skipping real-time message stream connection");
    return null;
  }

  const callbacks: MessageStreamCallbacks =
    typeof callbacksOrOnMessage === "function"
      ? { onMessage: callbacksOrOnMessage, onError: legacyOnError }
      : callbacksOrOnMessage;

  try {
    const token = getAccessToken();
    if (!token) {
      logger.error("Cannot connect to message stream: No access token");
      return null;
    }

    const directApiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
    const url = directApiBase
      ? `${directApiBase.replace(/\/$/, "")}${MESSAGE_ENDPOINTS.STREAM}`
      : `${getApiBaseUrl()}${MESSAGE_ENDPOINTS.STREAM}`;
    logger.info("Connecting to authenticated message stream", { url });

    const masterAbortController = new AbortController();
    let currentFetchAbort: AbortController | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1000;
    let isAborted = false;
    let hasConnected = false;

    masterAbortController.signal.addEventListener("abort", () => {
      isAborted = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (currentFetchAbort) currentFetchAbort.abort();
      callbacks.onStatusChange?.("disconnected");
    });

    const connect = async () => {
      if (isAborted) return;

      // Signed out (or refresh failed): stop instead of retrying forever.
      const currentToken = getAccessToken();
      if (!currentToken) {
        callbacks.onStatusChange?.("disconnected");
        return;
      }

      currentFetchAbort = new AbortController();

      try {
        // Read the token per attempt so reconnects use refreshed credentials.
        const response = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${currentToken}`,
            Accept: "text/event-stream",
          },
          signal: currentFetchAbort.signal,
        });

        if (response.status === 401) {
          await refreshAccessToken();
        }
        if (!response.ok) {
          throw new Error(`SSE connection failed: ${response.status}`);
        }

        if (hasConnected) {
          callbacks.onReconnected?.();
        }
        hasConnected = true;

        const reader = response.body?.getReader();
        const decoder = new TextDecoder();

        if (!reader) {
          throw new Error("No response body reader available");
        }

        retryDelay = 1000;
        callbacks.onStatusChange?.("connected");

        let buffer = "";
        let eventType = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            logger.info("Message stream ended by upstream");
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;

            // SSE fields are "name:value" with an optional single space; Spring omits it.
            const field = /^(event|data):\s?(.*)$/.exec(trimmedLine);
            if (field?.[1] === "event") {
              eventType = field[2].trim();
            } else if (field?.[1] === "data") {
              const dataStr = field[2];

              if (eventType === "connected") {
                logger.info("Connected to message stream");
                callbacks.onStatusChange?.("connected");
                continue;
              }
              if (eventType === "heartbeat") {
                continue;
              }

              try {
                const data = JSON.parse(dataStr);

                if (eventType === "new_message" || eventType === "message_sent") {
                  const messageData = data.message || data;
                  if (messageData && messageData.id) {
                    const message: Message = {
                      id: messageData.id,
                      conversationId: messageData.conversationId || data.conversationId,
                      senderId: messageData.senderId,
                      senderName: messageData.senderName || "Unknown",
                      senderImage: messageData.senderImage,
                      content: messageData.content,
                      timestamp: messageData.timestamp,
                      read: messageData.read || false,
                      readAt: messageData.readAt,
                      pinned: Boolean(messageData.pinned),
                    };
                    callbacks.onMessage(message, message.conversationId);
                  }
                } else if (eventType === "typing") {
                  if (callbacks.onTyping && data.conversationId) {
                    callbacks.onTyping(
                      data.conversationId,
                      data.userId,
                      Boolean(data.typing)
                    );
                  }
                } else if (eventType === "conversation_read") {
                  if (callbacks.onRead && data.conversationId) {
                    callbacks.onRead(
                      data.conversationId,
                      data.readBy,
                      data.readAt
                    );
                  }
                } else if (eventType === "message_pinned" || eventType === "message_unpinned") {
                  if (callbacks.onPin && data.conversationId && data.messageId) {
                    callbacks.onPin(
                      data.conversationId,
                      data.messageId,
                      eventType === "message_pinned",
                      data.pinnedBy
                    );
                  }
                }
              } catch (e) {
                logger.error("Error parsing SSE data", e, { line: trimmedLine });
              }
            }
          }
        }
      } catch (error) {
        if (!isAborted && (error as Error).name !== "AbortError") {
          logger.error("Error in message stream", error);
          callbacks.onError?.(error as Error);
        }
      }

      if (!isAborted) {
        callbacks.onStatusChange?.("reconnecting");
        logger.info(`Reconnecting message stream in ${retryDelay}ms...`);
        reconnectTimeout = setTimeout(() => {
          retryDelay = Math.min(retryDelay * 1.5, 15000);
          connect();
        }, retryDelay);
      }
    };

    connect();

    return masterAbortController;
  } catch (error) {
    logger.error("Error connecting to message stream", error);
    callbacks.onError?.(error as Error);
    return null;
  }
}
