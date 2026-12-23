"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/components/ui/toast";
import { Send, Search, MoreVertical, Phone, Video, Plus, Paperclip, Shield, Image as ImageIcon, Calendar, X, Loader2, Pin, FileText, Briefcase } from "lucide-react";
import Image from "next/image";
import { uploadPostMedia } from "@/lib/api/media";
import { getMediaUrl } from "@/lib/api/media";
import {
  getConversations,
  getMessages,
  sendMessage,
  markConversationAsRead,
  connectMessageStreamAuthenticated,
  findConversationByContext,
  createConversationWithContext,
  pinMessage,
  unpinMessage,
  searchCompanies,
  type Conversation,
  type Message,
  type CompanySummary,
} from "@/lib/api/messages";
import { getProfile, isOrganizationProfile } from "@/lib/api/profile";
import { getRfq } from "@/lib/api/rfq";
import { getOpportunity } from "@/lib/api/opportunities";
import {
  sendPresenceHeartbeat,
  sendTypingIndicator,
  getPresenceStatus,
  type PresenceInfo,
} from "@/lib/api/presence";
import { mockApiResponse, mockConversations, mockMessages } from "@/lib/dev-mock-api";

async function getRfqOwnerForThread(rfqId: string): Promise<string | null> {
  const res = await getRfq(rfqId);
  if (res.success && res.data) return res.data.organizationId;
  return null;
}

async function getOpportunityOwnerForThread(opportunityId: string): Promise<string | null> {
  const res = await getOpportunity(opportunityId);
  if (res.success && res.data) return res.data.organizationId;
  return null;
}
import { isDevMode } from "@/lib/dev-auth";
import { logger } from "@/lib/logger";

export default function MessagesPageWrapper() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>}>
      <MessagesPage />
    </Suspense>
  );
}

function MessagesPage() {
  const { user } = useAuth(true);
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const rfqThread = searchParams.get("rfq");
  const rfqSubject = searchParams.get("subject");
  const opportunityThread = searchParams.get("opportunity");
  const opportunitySubject = searchParams.get("subject");
  const ctxParam = searchParams.get("ctx");
  const openSchedulerParam = searchParams.get("openScheduler");
  const directRecipient = searchParams.get("to");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [showScheduler, setShowScheduler] = useState(false);
  const [meetingDate, setMeetingDate] = useState("");
  const [meetingTime, setMeetingTime] = useState("10:00");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [messageSearch, setMessageSearch] = useState("");
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyResults, setCompanyResults] = useState<CompanySummary[]>([]);
  const [searchingCompanies, setSearchingCompanies] = useState(false);
  const [pinnedMessageIds, setPinnedMessageIds] = useState<Set<string>>(new Set());
  const [myAccountId, setMyAccountId] = useState<string | null>(null);
  const [myOrgDisplayName, setMyOrgDisplayName] = useState<string | null>(null);
  const [meetingSchedulerUrl, setMeetingSchedulerUrl] = useState("");
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [streamStatus, setStreamStatus] = useState<"connected" | "reconnecting" | "disconnected">("disconnected");
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceInfo>>({});
  const typingResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const directRecipientHandledRef = useRef(false);
  const messageStreamAbortController = useRef<AbortController | null>(null);
  const selectedConversationRef = useRef<Conversation | null>(null);
  selectedConversationRef.current = selectedConversation;
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let legacy = "";
    try {
      legacy = localStorage.getItem("meeting_scheduler_url") || "";
    } catch { /* ignore */ }
    getProfile().then((res) => {
      if (res.success && res.data && isOrganizationProfile(res.data)) {
        setMyAccountId(res.data.id);
        setMyOrgDisplayName(res.data.displayName || null);
        const fromProfile = res.data.schedulerUrl?.trim();
        setMeetingSchedulerUrl(fromProfile || legacy);
      } else if (res.success && res.data && "id" in res.data) {
        setMyAccountId((res.data as { id: string }).id);
        const d = res.data as { displayName?: string };
        setMyOrgDisplayName(d.displayName || null);
        setMeetingSchedulerUrl(legacy);
      } else {
        setMeetingSchedulerUrl(legacy);
      }
    }).catch(() => {
      setMeetingSchedulerUrl(legacy);
    });
  }, []);

  useEffect(() => {
    if (openSchedulerParam === "1" || openSchedulerParam === "true") {
      setShowScheduler(true);
    }
  }, [openSchedulerParam]);

  // Auto-open organization thread for RFQ (context id = rfqId:yourOrgId for multi-bidder safety)
  useEffect(() => {
    if (!rfqThread || isDevMode()) return;
    if (!ctxParam && !myAccountId) return;
    const contextId = ctxParam || `${rfqThread}:${myAccountId}`;
    loadConversations().then(() => {
      findConversationByContext("RFQ", contextId).then((result) => {
        if (result.success && result.data) {
          setSelectedConversation(result.data);
          return;
        }
        if (myAccountId) {
          getRfqOwnerForThread(rfqThread).then((ownerId) => {
            if (!ownerId || ownerId === myAccountId) return;
            createConversationWithContext(ownerId, "RFQ", contextId).then((created) => {
              if (created.success && created.data) setSelectedConversation(created.data);
            });
          });
        }
      }).catch(() => {
        logger.debug("No existing conversation for RFQ context", { rfqThread, contextId });
      });
    });
  }, [rfqThread, ctxParam, myAccountId]);

  useEffect(() => {
    if (!opportunityThread || isDevMode()) return;
    if (!ctxParam && !myAccountId) return;
    const contextId = ctxParam || `${opportunityThread}:${myAccountId}`;
    loadConversations().then(() => {
      findConversationByContext("OPPORTUNITY", contextId).then((result) => {
        if (result.success && result.data) {
          setSelectedConversation(result.data);
          return;
        }
        if (myAccountId) {
          getOpportunityOwnerForThread(opportunityThread).then((ownerId) => {
            if (!ownerId || ownerId === myAccountId) return;
            createConversationWithContext(ownerId, "OPPORTUNITY", contextId).then((created) => {
              if (created.success && created.data) setSelectedConversation(created.data);
            });
          });
        }
      }).catch(() => {
        logger.debug("No existing conversation for opportunity context", { opportunityThread, contextId });
      });
    });
  }, [opportunityThread, ctxParam, myAccountId]);

  useEffect(() => {
    if (!selectedConversation || isDevMode()) return;
    sendPresenceHeartbeat();
    const id = setInterval(() => {
      sendPresenceHeartbeat();
    }, 60_000);
    return () => clearInterval(id);
  }, [selectedConversation?.id]);

  // Open (or start) a direct conversation with a company via ?to=<accountId>
  useEffect(() => {
    if (!directRecipient || isDevMode()) return;
    if (!myAccountId || directRecipient === myAccountId) return;
    if (directRecipientHandledRef.current) return;
    directRecipientHandledRef.current = true;
    loadConversations().then(() => {
      setConversations((prev) => {
        const existing = prev.find((c) => c.otherUserId === directRecipient);
        setSelectedConversation(
          existing ||
            ({
              id: "",
              otherUserId: directRecipient,
              otherUserName: "New message",
              unreadCount: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            } as Conversation)
        );
        return prev;
      });
    });
  }, [directRecipient, myAccountId]);

  // Company directory search for the new-message picker (debounced)
  useEffect(() => {
    if (!showNewMessage || isDevMode()) return;
    const handle = setTimeout(() => {
      setSearchingCompanies(true);
      searchCompanies(companyQuery.trim(), 0)
        .then((rows) => setCompanyResults((Array.isArray(rows) ? rows : []).filter((r) => r.id !== myAccountId)))
        .catch(() => setCompanyResults([]))
        .finally(() => setSearchingCompanies(false));
    }, 300);
    return () => clearTimeout(handle);
  }, [companyQuery, showNewMessage, myAccountId]);

  const handleSelectCompany = (company: CompanySummary) => {
    const existing = conversations.find((c) => c.otherUserId === company.id);
    setSelectedConversation(
      existing ||
        ({
          id: "",
          otherUserId: company.id,
          otherUserName: company.displayName,
          unreadCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Conversation)
    );
    setShowNewMessage(false);
    setCompanyQuery("");
    setCompanyResults([]);
  };

  // Load messages when conversation is selected
  useEffect(() => {
    setOtherUserTyping(false);
    if (selectedConversation) {
      if (selectedConversation.id) {
        loadMessages(selectedConversation.id);
        const openedId = selectedConversation.id;
        setConversations((prev) =>
          prev.map((conv) => (conv.id === openedId && conv.unreadCount ? { ...conv, unreadCount: 0 } : conv))
        );
        // Mark conversation as read when selected (skip in dev mode or if backend unavailable)
        if (!isDevMode()) {
          markConversationAsRead(selectedConversation.id).catch((error) => {
            // Silently fail - this is not critical for functionality
            logger.debug("Failed to mark conversation as read", error);
          });
        }
      } else {
        // Pending new conversation — no messages yet
        setMessages([]);
      }
    }
  }, [selectedConversation?.id]);

  // Fetch online presence for conversation participants
  useEffect(() => {
    if (isDevMode() || conversations.length === 0) return;
    const ids = Array.from(new Set(conversations.map((c) => c.otherUserId).filter(Boolean)));
    if (!ids.length) return;

    const fetchPresence = () => {
      getPresenceStatus(ids).then((status) => {
        setPresenceMap((prev) => ({ ...prev, ...status }));
      });
    };

    fetchPresence();
    const interval = setInterval(fetchPresence, 30_000);
    return () => clearInterval(interval);
  }, [conversations]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    scrollToBottom();
  }, [messages, otherUserTyping]);

  // Connect to real-time message stream
  useEffect(() => {
    if (isDevMode()) {
      // In dev mode, use polling as fallback
      if (!selectedConversation) return;

      const interval = setInterval(() => {
        loadMessages(selectedConversation.id, false); // Silent refresh
      }, 5000);

      return () => clearInterval(interval);
    }

    if (!user) return;

    // Connect to real-time SSE stream
    const abortController = connectMessageStreamAuthenticated({
      onMessage: (message, conversationId) => {
        const currentSelected = selectedConversationRef.current;
        const isCurrent = currentSelected?.id === conversationId;

        // If this message is for the currently selected conversation, add it
        if (isCurrent) {
          setMessages((prev) => {
            // Check if message already exists (avoid duplicates)
            if (prev.some((m) => m.id === message.id)) {
              return prev;
            }
            return [...prev, message];
          });

          // If incoming message from other party while thread is open, mark as read
          if (myAccountId && message.senderId !== myAccountId) {
            markConversationAsRead(conversationId).catch(() => {});
          }
        }

        // Update conversation list to show new message
        const isOwnMessage = !!myAccountId && message.senderId === myAccountId;
        setConversations((prev) => {
          const exists = prev.some((conv) => conv.id === conversationId);
          if (!exists) {
            loadConversations();
            return prev;
          }
          return prev.map((conv) =>
            conv.id === conversationId
              ? {
                  ...conv,
                  lastMessage: message.content,
                  lastMessageTime: message.timestamp,
                  lastMessageSenderId: message.senderId,
                  unreadCount: isCurrent || isOwnMessage ? 0 : conv.unreadCount + 1,
                }
              : conv
          );
        });
      },
      onTyping: (conversationId, userId, isTyping) => {
        const currentSelected = selectedConversationRef.current;
        if (currentSelected?.id === conversationId && userId !== myAccountId) {
          setOtherUserTyping(isTyping);
          if (typingResetTimerRef.current) clearTimeout(typingResetTimerRef.current);
          if (isTyping) {
            typingResetTimerRef.current = setTimeout(() => {
              setOtherUserTyping(false);
            }, 3500);
          }
        }
      },
      onRead: (conversationId) => {
        const currentSelected = selectedConversationRef.current;
        if (currentSelected?.id === conversationId) {
          setMessages((prev) =>
            prev.map((msg) => (!msg.read ? { ...msg, read: true } : msg))
          );
        }
      },
      onPin: (conversationId, messageId, pinned) => {
        const currentSelected = selectedConversationRef.current;
        if (currentSelected?.id === conversationId) {
          setPinnedMessageIds((prev) => {
            const next = new Set(prev);
            if (pinned) next.add(messageId);
            else next.delete(messageId);
            return next;
          });
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, pinned } : m))
          );
        }
      },
      onStatusChange: (status) => {
        setStreamStatus(status);
      },
      onReconnected: () => {
        // Catch up on anything sent while the stream was down.
        loadConversations();
        const current = selectedConversationRef.current;
        if (current?.id) loadMessages(current.id, false);
      },
      onError: (error) => {
        logger.error("Message stream error", error);
      },
    });

    messageStreamAbortController.current = abortController;

    return () => {
      if (abortController) {
        abortController.abort();
      }
    };
  }, [user, myAccountId]);

  const loadConversations = async () => {
    try {
      setIsLoading(true);
      
      // Filter conversations by search query if provided
      let filtered = mockConversations;
      if (searchQuery) {
        filtered = mockConversations.filter((conv) =>
          conv.otherUserName.toLowerCase().includes(searchQuery.toLowerCase())
        );
      }

      const result = await mockApiResponse(
        () => getConversations({ page: 0, size: 50, search: searchQuery || undefined }),
        filtered
      );

      if (result.success && Array.isArray(result.data)) {
        setConversations(result.data);
      }
    } catch (error) {
      logger.error("Error loading conversations", error);
    } finally {
      setIsLoading(false);
    }
  };

  const loadMessages = async (conversationId: string, showLoading = true) => {
    try {
      if (showLoading) setIsLoading(true);

      // In dev mode, use mock messages
      if (isDevMode() && mockMessages[conversationId]) {
        const mockMessagesForConv = mockMessages[conversationId];
        // Sort by timestamp
        const sortedMessages = [...mockMessagesForConv].sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
        setMessages(sortedMessages);
        if (showLoading) setIsLoading(false);
        return;
      }

      const result = await mockApiResponse(
        () => getMessages(conversationId, { page: 0, size: 100 }),
        mockMessages[conversationId] || []
      );

      if (result.success && Array.isArray(result.data)) {
        setMessages(result.data);
        setPinnedMessageIds(
          new Set(result.data.filter((m) => m.pinned).map((m) => m.id))
        );
      }
    } catch (error) {
      logger.error("Error loading messages", error);
    } finally {
      if (showLoading) setIsLoading(false);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent, overrideContent?: string) => {
    if (e) e.preventDefault();
    const content = overrideContent || newMessage.trim();
    if (!content || !selectedConversation || isSending) return;

    const messageContent = content;
    setNewMessage("");
    if (selectedConversation && !isDevMode()) {
      sendTypingIndicator(selectedConversation.id, false).catch(() => {});
    }
    setIsSending(true);

    // Optimistically add message to UI
    const currentUserId = myAccountId || user?.email || "dev@test.com";
    const tempMessage: Message = {
      id: `temp-${Date.now()}`,
      conversationId: selectedConversation.id,
      senderId: currentUserId,
      senderName: user?.name || "You",
      senderImage: "",
      content: messageContent,
      timestamp: new Date().toISOString(),
      read: false,
    };

    setMessages((prev) => [...prev, tempMessage]);

    try {
      const result = await mockApiResponse(
        () =>
          sendMessage({
            conversationId: selectedConversation.id || undefined,
            recipientId: selectedConversation.otherUserId,
            content: messageContent,
          }),
        {
          ...tempMessage,
          id: `msg-${Date.now()}`,
          read: false,
        }
      );

      if (result.success && result.data) {
        // Replace temp message with real one; the live stream may already have added it.
        const sent = result.data;
        setMessages((prev) =>
          prev.some((msg) => msg.id === sent.id)
            ? prev.filter((msg) => msg.id !== tempMessage.id)
            : prev.map((msg) => (msg.id === tempMessage.id ? sent : msg))
        );

        // Update conversation list
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === selectedConversation.id
              ? {
                  ...conv,
                  lastMessage: messageContent,
                  lastMessageTime: result.data!.timestamp,
                  lastMessageSenderId: result.data!.senderId,
                  unreadCount: 0,
                }
              : conv
          )
        );

        // If this was a brand-new direct conversation, adopt the created id and refresh the list.
        if (!selectedConversation.id && result.data.conversationId) {
          const newConvId = result.data.conversationId;
          setSelectedConversation((prev) =>
            prev ? ({ ...prev, id: newConvId } as Conversation) : prev
          );
          loadConversations();
        }
      } else {
        // Remove temp message on error
        setMessages((prev) => prev.filter((msg) => msg.id !== tempMessage.id));
        toast(result.message || "Failed to send message", "error");
      }
    } catch (error) {
      logger.error("Error sending message", error);
      // Remove temp message on error
      setMessages((prev) => prev.filter((msg) => msg.id !== tempMessage.id));
      toast("Failed to send message. Please try again.", "error");
    } finally {
      setIsSending(false);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInHours = (now.getTime() - date.getTime()) / (1000 * 60 * 60);

    if (diffInHours < 1) {
      const diffInMinutes = Math.floor(diffInHours * 60);
      if (diffInMinutes < 1) return "Just now";
      return `${diffInMinutes}m ago`;
    } else if (diffInHours < 24) {
      return date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
    } else if (diffInHours < 48) {
      return "Yesterday";
    } else {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
      });
    }
  };

  const filteredConversations = conversations.filter((conv) =>
    conv.otherUserName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Update conversations when search query changes (debounced)
  useEffect(() => {
    const timer = setTimeout(() => {
      loadConversations();
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  if (!user) {
    return null; // useAuth hook handles loading/redirect
  }

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Messages</h1>
            <p className="text-sm text-gray-500 mt-1">
              Organization threads — company-to-company, tied to RFQs and deals when applicable
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewMessage(true)}
            aria-label="New message"
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Plus className="w-5 h-5 text-gray-600" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Conversations List */}
        <div className="w-full md:w-80 bg-white border-r border-gray-200 flex flex-col">
          {/* Search */}
          <div className="p-4 border-b border-gray-200">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-gray-800">Messages</h2>
              <button
                type="button"
                onClick={() => setShowNewMessage(true)}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-dark"
              >
                <Plus className="w-4 h-4" />
                New
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          {/* Conversations */}
          <div className="flex-1 overflow-y-auto">
            {isLoading && conversations.length === 0 ? (
              <div className="space-y-0">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="p-4 flex items-start gap-3 border-b border-gray-100 animate-pulse">
                    <div className="w-12 h-12 rounded-full bg-gray-200 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="flex justify-between">
                        <div className="h-4 w-28 bg-gray-200 rounded" />
                        <div className="h-3 w-12 bg-gray-200 rounded" />
                      </div>
                      <div className="h-3 w-40 bg-gray-200 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="text-center py-12 px-4">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Send className="w-8 h-8 text-gray-400" />
                </div>
                <p className="text-gray-500">No conversations found</p>
                <p className="text-sm text-gray-400 mt-1">
                  Start a new conversation to begin messaging
                </p>
              </div>
            ) : (
              filteredConversations.map((conversation) => (
                <button
                  key={conversation.id}
                  onClick={() => setSelectedConversation(conversation)}
                  className={`w-full p-4 flex items-start gap-3 hover:bg-gray-50 transition-colors border-b border-gray-100 ${
                    selectedConversation?.id === conversation.id ? "bg-blue-50 border-l-4 border-l-primary" : ""
                  }`}
                >
                  <div className="relative flex-shrink-0">
                    <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-white font-semibold">
                      {conversation.otherUserImage ? (
                        <Image
                          src={conversation.otherUserImage}
                          alt={conversation.otherUserName}
                          width={48}
                          height={48}
                          className="rounded-full"
                        />
                      ) : (
                        conversation.otherUserName.charAt(0).toUpperCase()
                      )}
                    </div>
                    {conversation.unreadCount > 0 ? (
                      <div className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full flex items-center justify-center text-white text-xs font-bold">
                        {conversation.unreadCount > 9 ? "9+" : conversation.unreadCount}
                      </div>
                    ) : presenceMap[conversation.otherUserId]?.online ? (
                      <div className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-white" title="Online" />
                    ) : (
                      <div className="absolute bottom-0 right-0 w-3 h-3 bg-gray-300 rounded-full border-2 border-white" title="Offline" />
                    )}
                  </div>
                  <div className="flex-1 text-left overflow-hidden min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-semibold text-gray-800 truncate">
                        {conversation.otherUserName}
                      </h3>
                      <span className="text-xs text-gray-500 flex-shrink-0 ml-2">
                        {conversation.lastMessageTime && formatTime(conversation.lastMessageTime)}
                      </span>
                    </div>
                    <p
                      className={`text-sm truncate ${
                        conversation.unreadCount > 0
                          ? "text-gray-800 font-medium"
                          : "text-gray-500"
                      }`}
                    >
                      {conversation.lastMessage || "No messages yet"}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Chat Area */}
        {selectedConversation ? (
          <div className="flex-1 flex flex-col bg-white">
            {/* Chat Header */}
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-white shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-white font-semibold">
                  {selectedConversation.otherUserImage ? (
                    <Image
                      src={selectedConversation.otherUserImage}
                      alt={selectedConversation.otherUserName}
                      width={40}
                      height={40}
                      className="rounded-full"
                    />
                  ) : (
                    selectedConversation.otherUserName.charAt(0).toUpperCase()
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-semibold text-gray-800">
                      {selectedConversation.otherUserName}
                    </h2>
                    <span
                      title="TLS encryption in transit between your browser and our servers — not end-to-end encryption."
                      className="inline-flex"
                    >
                      <Shield className="w-3.5 h-3.5 text-blue-400" aria-hidden />
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-gray-500">
                    {presenceMap[selectedConversation.otherUserId]?.online ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        Online
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-gray-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                        Offline
                      </span>
                    )}
                    <span className="text-gray-300">·</span>
                    {myOrgDisplayName && (
                      <>
                        <span className="truncate max-w-[min(140px,40vw)] font-medium text-gray-600">{myOrgDisplayName}</span>
                        <span className="text-gray-400" aria-hidden>⟷</span>
                      </>
                    )}
                    <span className="truncate max-w-[min(160px,45vw)] font-medium text-gray-700">{selectedConversation.otherUserName}</span>
                    <span className="text-gray-300">·</span>
                    <span>
                      {selectedConversation.contextType === "RFQ" && "RFQ context"}
                      {selectedConversation.contextType === "OPPORTUNITY" && "Opportunity context"}
                      {!selectedConversation.contextType &&
                        (selectedConversation.otherUserType === "ORGANIZATION" ? "Org thread" : "Direct")}
                    </span>
                    {streamStatus === "connected" && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Live
                      </span>
                    )}
                    {streamStatus === "reconnecting" && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                        Reconnecting…
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                  title="Call"
                >
                  <Phone className="w-5 h-5 text-gray-600" />
                </button>
                <button
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                  title="Schedule meeting"
                  onClick={() => setShowScheduler(true)}
                >
                  <Video className="w-5 h-5 text-gray-600" />
                </button>
                <button
                  className={`p-2 rounded-full transition-colors ${showMessageSearch ? 'bg-primary/10 text-primary' : 'hover:bg-gray-100 text-gray-600'}`}
                  title="Search messages"
                  onClick={() => { setShowMessageSearch(!showMessageSearch); setMessageSearch(""); }}
                >
                  <Search className="w-5 h-5" />
                </button>
                <button
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                  title="More options"
                >
                  <MoreVertical className="w-5 h-5 text-gray-600" />
                </button>
              </div>
            </div>

            {/* Thread context banner */}
            {rfqThread && rfqSubject && (
              <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-100 flex items-center gap-2 text-sm">
                <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                <span className="text-blue-700 font-medium">Thread:</span>
                <span className="text-blue-600 truncate">{decodeURIComponent(rfqSubject)}</span>
                <a href={`/rfq/${rfqThread}`} className="ml-auto text-xs text-blue-500 hover:underline flex-shrink-0">View RFQ</a>
              </div>
            )}
            {opportunityThread && opportunitySubject && (
              <div className="px-4 py-2.5 bg-teal-50 border-b border-teal-100 flex items-center gap-2 text-sm">
                <Briefcase className="w-4 h-4 text-teal-600 flex-shrink-0" />
                <span className="text-teal-800 font-medium">Opportunity:</span>
                <span className="text-teal-700 truncate">{decodeURIComponent(opportunitySubject)}</span>
                <a href="/opportunities" className="ml-auto text-xs text-teal-600 hover:underline flex-shrink-0">Opportunities hub</a>
              </div>
            )}

            {/* In-thread search bar */}
            {showMessageSearch && (
              <div className="px-4 py-2 border-b bg-white flex items-center gap-2">
                <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <input
                  type="text"
                  value={messageSearch}
                  onChange={(e) => setMessageSearch(e.target.value)}
                  placeholder="Search in this conversation..."
                  className="flex-1 text-sm bg-transparent outline-none"
                  autoFocus
                />
                {messageSearch && (
                  <span className="text-xs text-gray-500 flex-shrink-0">
                    {messages.filter(m => m.content.toLowerCase().includes(messageSearch.toLowerCase())).length} results
                  </span>
                )}
                <button onClick={() => { setShowMessageSearch(false); setMessageSearch(""); }} className="p-1 hover:bg-gray-100 rounded">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>
            )}

            {/* Pinned messages */}
            {pinnedMessageIds.size > 0 && (
              <div className="px-4 py-2 border-b bg-amber-50 flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                <span className="text-xs text-amber-700 font-medium">{pinnedMessageIds.size} pinned message{pinnedMessageIds.size > 1 ? 's' : ''}</span>
              </div>
            )}

            {/* Messages */}
            <div
              ref={messagesContainerRef}
              className="flex-1 overflow-y-auto p-6 space-y-4 bg-gray-50"
            >
              {isLoading && messages.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-gray-500">No messages yet</p>
                  <p className="text-sm text-gray-400 mt-1">Start the conversation!</p>
                </div>
              ) : (
                messages.map((message, index) => {
                  const currentUserId = myAccountId || user?.email || "";
                  const isOwnMessage =
                    (myAccountId && message.senderId === myAccountId) ||
                    (!myAccountId && message.senderId === currentUserId) ||
                    message.senderId === "dev@test.com" ||
                    (isDevMode() && message.senderName === user?.name);
                  const showDateSeparator =
                    index === 0 ||
                    new Date(message.timestamp).toDateString() !==
                      new Date(messages[index - 1].timestamp).toDateString();

                  return (
                    <div key={message.id}>
                      {showDateSeparator && (
                        <div className="flex items-center justify-center my-4">
                          <div className="bg-gray-200 h-px flex-1"></div>
                          <span className="px-3 text-xs text-gray-500">
                            {new Date(message.timestamp).toLocaleDateString("en-US", {
                              month: "long",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                          <div className="bg-gray-200 h-px flex-1"></div>
                        </div>
                      )}
                      <div className={`flex group/msg ${isOwnMessage ? "justify-end" : "justify-start"}`}>
                        <div className="relative">
                          <div
                            className={`max-w-xs lg:max-w-md px-4 py-2 rounded-2xl ${
                              isOwnMessage
                                ? "bg-primary text-white"
                                : "bg-white text-gray-800 border border-gray-200"
                            } ${pinnedMessageIds.has(message.id) ? "ring-2 ring-amber-300" : ""} ${
                              messageSearch && message.content.toLowerCase().includes(messageSearch.toLowerCase()) ? "ring-2 ring-yellow-400 bg-yellow-50" : ""
                            }`}
                          >
                            {pinnedMessageIds.has(message.id) && (
                              <div className="flex items-center gap-1 text-[10px] text-amber-600 mb-1">
                                <Pin className="w-2.5 h-2.5" /> Pinned
                              </div>
                            )}
                            {!isOwnMessage && (
                              <p className="text-xs font-semibold mb-1 text-gray-600">
                                {message.senderName}
                              </p>
                            )}
                            <p className="text-sm whitespace-pre-wrap break-words">
                              {message.content}
                            </p>
                            <p
                              className={`text-xs mt-1 ${
                                isOwnMessage ? "text-blue-100" : "text-gray-500"
                              }`}
                            >
                              {formatTime(message.timestamp)}
                              {isOwnMessage && message.read && (
                                <span className="ml-1">✓✓</span>
                              )}
                            </p>
                          </div>
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              const isPinned = pinnedMessageIds.has(message.id);
                              const res = isPinned
                                ? await unpinMessage(message.id)
                                : await pinMessage(message.id);
                              if (res.success) {
                                setPinnedMessageIds((prev) => {
                                  const next = new Set(prev);
                                  if (isPinned) next.delete(message.id);
                                  else next.add(message.id);
                                  return next;
                                });
                              } else {
                                toast(res.message || "Could not update pin", "error");
                              }
                            }}
                            className={`absolute -top-2 ${isOwnMessage ? '-left-6' : '-right-6'} opacity-0 group-hover/msg:opacity-100 transition-opacity p-1 rounded-full hover:bg-gray-200 ${
                              pinnedMessageIds.has(message.id) ? 'text-amber-500 opacity-100' : 'text-gray-400'
                            }`}
                            title={pinnedMessageIds.has(message.id) ? "Unpin message" : "Pin message"}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              {otherUserTyping && (
                <div className="flex justify-start">
                  <div className="bg-white text-gray-600 border border-gray-200 px-4 py-2 rounded-2xl flex items-center gap-2 shadow-xs text-xs">
                    <span className="font-medium text-gray-600">{selectedConversation.otherUserName} is typing</span>
                    <span className="inline-flex gap-1 items-center">
                      <span className="w-1.5 h-1.5 bg-primary/70 rounded-full animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-1.5 h-1.5 bg-primary/70 rounded-full animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-1.5 h-1.5 bg-primary/70 rounded-full animate-bounce" />
                    </span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Input */}
            <form
              onSubmit={handleSendMessage}
              className="px-6 py-3 border-t border-gray-200 bg-white"
            >
              <p className="text-[11px] text-gray-500 mb-2 leading-snug">
                Organization-to-organization thread. Messages are encrypted in transit (TLS). Typing and presence are
                best-effort and may not reflect all clients.
              </p>
              <div className="flex items-center gap-2">
                <label
                  className={`p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors ${uploadingFile ? "opacity-50 pointer-events-none" : "cursor-pointer"}`}
                  title="Attach file"
                >
                  {uploadingFile ? <Loader2 className="w-5 h-5 animate-spin" /> : <Paperclip className="w-5 h-5" />}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.zip"
                    className="hidden"
                    disabled={uploadingFile}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file && selectedConversation) {
                        setUploadingFile(true);
                        try {
                          const uploadRes = await uploadPostMedia(file);
                          if (uploadRes.success && uploadRes.data?.mediaIds?.length) {
                            const mediaId = uploadRes.data.mediaIds[0];
                            const url = getMediaUrl(mediaId);
                            await handleSendMessage(undefined, `📎 ${file.name}\n${url}`);
                          } else {
                            await handleSendMessage(undefined, `📎 ${file.name} (upload failed)`);
                          }
                        } catch {
                          await handleSendMessage(undefined, `📎 ${file.name} (upload failed)`);
                        }
                        setUploadingFile(false);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
                <label
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                  title="Send image"
                >
                  <ImageIcon className="w-5 h-5" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingFile}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file && selectedConversation) {
                        setUploadingFile(true);
                        try {
                          const uploadRes = await uploadPostMedia(file);
                          if (uploadRes.success && uploadRes.data?.mediaIds?.length) {
                            const mediaId = uploadRes.data.mediaIds[0];
                            const url = getMediaUrl(mediaId);
                            await handleSendMessage(undefined, `🖼️ ${file.name}\n${url}`);
                          } else {
                            await handleSendMessage(undefined, `🖼️ ${file.name} (upload failed)`);
                          }
                        } catch {
                          await handleSendMessage(undefined, `🖼️ ${file.name} (upload failed)`);
                        }
                        setUploadingFile(false);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => {
                    const v = e.target.value;
                    setNewMessage(v);
                    if (!selectedConversation || isDevMode()) return;
                    sendTypingIndicator(selectedConversation.id, v.length > 0).catch(() => {});
                    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                    typingTimeoutRef.current = setTimeout(() => {
                      sendTypingIndicator(selectedConversation.id, false).catch(() => {});
                    }, 2000);
                  }}
                  placeholder="Type a message..."
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
                  disabled={isSending}
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || isSending}
                  className="p-2 bg-primary text-white rounded-full hover:bg-primary-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Send message"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
              <div className="flex items-center justify-between mt-1 px-2">
                <div className="flex items-center gap-1 text-[10px] text-gray-400">
                  <Shield className="w-3 h-3" />
                  <span>Secured with TLS</span>
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center bg-white">
            <div className="text-center">
              <div className="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Send className="w-12 h-12 text-gray-400" />
              </div>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">
                Select a conversation
              </h3>
              <p className="text-gray-500">
                Choose a conversation from the list to start messaging
              </p>
            </div>
          </div>
        )}
      </div>

      {/* New Message Modal (company directory picker) */}
      {showNewMessage && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24"
          onClick={() => setShowNewMessage(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b p-4">
              <h3 className="font-semibold text-gray-800">New message</h3>
              <button
                type="button"
                onClick={() => setShowNewMessage(false)}
                className="p-1 hover:bg-gray-100 rounded-lg"
              >
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="p-4">
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <input
                  autoFocus
                  type="text"
                  placeholder="Search companies..."
                  value={companyQuery}
                  onChange={(e) => setCompanyQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="max-h-72 overflow-y-auto">
                {searchingCompanies ? (
                  <div className="py-6 text-center text-sm text-gray-500">Searching…</div>
                ) : companyResults.length === 0 ? (
                  <div className="py-6 text-center text-sm text-gray-500">
                    {companyQuery ? "No companies found" : "Type to search companies"}
                  </div>
                ) : (
                  companyResults.map((company) => (
                    <button
                      key={company.id}
                      type="button"
                      onClick={() => handleSelectCompany(company)}
                      className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 text-left"
                    >
                      <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-white text-sm font-semibold flex-shrink-0">
                        {company.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">
                          {company.displayName}
                        </p>
                        {(company.city || company.country) && (
                          <p className="text-xs text-gray-500 truncate">
                            {[company.city, company.country].filter(Boolean).join(", ")}
                          </p>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Meeting Scheduler Modal */}
      {showScheduler && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
            <div className="p-6 border-b flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-primary" />
                Schedule a Meeting
              </h2>
              <button onClick={() => setShowScheduler(false)} className="p-1 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                <input
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  min={new Date().toISOString().split("T")[0]}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Time</label>
                <input
                  type="time"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Platform</label>
                <div className="grid grid-cols-3 gap-2">
                  {["Google Meet", "Zoom", "Teams"].map((platform) => (
                    <button
                      key={platform}
                      type="button"
                      className="px-3 py-2 text-xs border border-gray-200 rounded-lg hover:border-primary hover:bg-primary/5 transition-colors font-medium"
                    >
                      {platform}
                    </button>
                  ))}
                </div>
              </div>
              {meetingSchedulerUrl ? (
                <a
                  href={meetingSchedulerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center px-4 py-2.5 bg-slate-800 text-white rounded-lg font-medium text-sm hover:bg-slate-900"
                >
                  Open scheduling page (Calendly / Bookings)
                </a>
              ) : null}
              <button
                onClick={async () => {
                  if (meetingDate && selectedConversation) {
                    const meetingMsg = `[Meeting Scheduled] ${meetingDate} at ${meetingTime}`;
                    await handleSendMessage(undefined, meetingMsg);
                    setShowScheduler(false);
                    setMeetingDate("");
                    setMeetingTime("10:00");
                  }
                }}
                disabled={!meetingDate}
                className="w-full px-4 py-2.5 bg-primary text-white rounded-lg font-medium text-sm hover:bg-primary-dark disabled:opacity-50 transition-colors"
              >
                Send meeting note in thread
              </button>
              <p className="text-xs text-gray-400 text-center">
                Add your Calendly or Microsoft Bookings URL in Settings for one-click scheduling.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
