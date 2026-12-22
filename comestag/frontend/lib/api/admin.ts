import { authenticatedDelete, authenticatedGet, authenticatedPost } from "./api-client";
import { logger } from "@/lib/logger";

const ADMIN_ENDPOINTS = {
  STATS: "/v1/admin/stats",
  OVERVIEW: "/v1/admin/overview",
  ORGANIZATIONS: "/v1/admin/organizations",
  PENDING_ORGANIZATIONS: "/v1/admin/organizations/pending",
  APPROVE_ORGANIZATION: (orgId: string) => `/v1/admin/organizations/${orgId}/approve`,
  VERIFY_ORGANIZATION: (orgId: string) => `/v1/admin/organizations/${orgId}/verify`,
  UNVERIFY_ORGANIZATION: (orgId: string) => `/v1/admin/organizations/${orgId}/unverify`,
  ACCOUNTS: "/v1/admin/accounts",
  ACCOUNT_STATUS: (accountId: string) => `/v1/admin/accounts/${accountId}/status`,
  DELETE_ACCOUNT: (accountId: string) => `/v1/admin/accounts/${accountId}`,
  SUBSCRIPTIONS: "/v1/admin/subscriptions",
  RFQS: "/v1/admin/rfqs",
  RFQ_STATUS: (rfqId: string) => `/v1/admin/rfqs/${rfqId}/status`,
  DELETE_RFQ: (rfqId: string) => `/v1/admin/rfqs/${rfqId}`,
  POSTS: "/v1/admin/posts",
  DELETE_POST: (postId: string) => `/v1/admin/posts/${postId}`,
  EVENTS: "/v1/admin/events",
  DELETE_EVENT: (eventId: string) => `/v1/admin/events/${eventId}`,
  CONTACT_MESSAGES: "/v1/admin/contact-messages",
  MARK_CONTACT_READ: (messageId: string) => `/v1/admin/contact-messages/${messageId}/read`,
  DELETE_CONTACT_MESSAGE: (messageId: string) => `/v1/admin/contact-messages/${messageId}`,
  CONVERSATIONS: "/v1/admin/conversations",
};

export interface AdminStats {
  totalOrganizations: number;
  totalConsumers: number;
  totalAdmins: number;
  pendingOrganizations: number;
  totalContactMessages: number;
  unreadContactMessages: number;
  totalConversations: number;
}

export interface AdminOverview extends AdminStats {
  totalRfqs: number;
  openRfqs: number;
  totalPosts: number;
  totalEvents: number;
  activeSubscriptions: number;
  trialingSubscriptions: number;
  pastDueSubscriptions: number;
  canceledSubscriptions: number;
  estimatedMrrUsd: number;
  monthlyPriceUsd: number;
  trialDays: number;
  stripeConfigured: boolean;
}

export interface Organization {
  id: string;
  displayName: string;
  website: string;
  industry?: { id: number; name: string };
  established?: string;
  size?: string;
  approved: boolean;
  verified?: boolean;
  whoWeAre?: string;
  whatWeDo?: string;
  country?: string;
  state?: string;
  city?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAccount {
  id: string;
  displayName: string;
  email: string;
  type: "ORG" | "CONSUMER" | "ADMIN";
  status: "ACTIVE" | "PENDING" | "LOCKED";
  emailVerified: boolean;
  createdAt?: string;
}

export interface AdminSubscription {
  id: string;
  accountId: string;
  organizationName: string;
  email: string;
  stripeCustomerId: string;
  stripeSubscriptionId?: string;
  status: string;
  trialEndsAt?: string;
  currentPeriodEndsAt?: string;
  cancelAtPeriodEnd: boolean;
  updatedAt?: string;
}

export interface AdminRfq {
  id: string;
  organizationId: string;
  organizationName: string;
  title: string;
  category?: string;
  budget?: number;
  budgetCurrency?: string;
  status: string;
  visibility: string;
  deadline?: string;
  createdAt?: string;
}

export interface AdminPost {
  id: string;
  orgId: string;
  organizationName: string;
  body: string;
  reactionsCount: number;
  commentsCount: number;
  views: number;
  createdAt?: string;
}

export interface AdminEvent {
  id: string;
  orgId: string;
  organizationName: string;
  title: string;
  mode: string;
  startAt?: string;
  registeredCount: number;
  viewers: number;
  createdAt?: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  participant1Id: string;
  participant2Id: string;
  lastMessageId?: string;
  lastMessageTime?: string;
  createdAt: string;
  updatedAt: string;
}

export async function getAdminStats(): Promise<AdminStats | null> {
  try {
    const response = await authenticatedGet<AdminStats>(ADMIN_ENDPOINTS.STATS);
    return response.success && response.data ? response.data : null;
  } catch (error) {
    logger.error("Failed to fetch admin stats", error);
    return null;
  }
}

export async function getAdminOverview(): Promise<AdminOverview | null> {
  try {
    const response = await authenticatedGet<AdminOverview>(ADMIN_ENDPOINTS.OVERVIEW);
    return response.success && response.data ? response.data : null;
  } catch (error) {
    logger.error("Failed to fetch admin overview", error);
    return null;
  }
}

export interface AdminPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
}

interface PageResult<T> {
  items?: T[];
  totalItems?: number;
  totalPages?: number;
}

async function getAdminPage<T>(endpoint: string, label: string): Promise<AdminPage<T>> {
  try {
    const response = await authenticatedGet<PageResult<T>>(endpoint);
    if (response.success && response.data) {
      return {
        content: response.data.items ?? [],
        totalElements: response.data.totalItems ?? 0,
        totalPages: response.data.totalPages ?? 0,
      };
    }
  } catch (error) {
    logger.error(`Failed to list ${label}`, error);
  }
  return { content: [], totalElements: 0, totalPages: 0 };
}

export function listOrganizations(page: number = 0): Promise<AdminPage<Organization>> {
  return getAdminPage(`${ADMIN_ENDPOINTS.ORGANIZATIONS}?page=${page}`, "organizations");
}

export function listPendingOrganizations(page: number = 0): Promise<AdminPage<Organization>> {
  return getAdminPage(`${ADMIN_ENDPOINTS.PENDING_ORGANIZATIONS}?page=${page}`, "pending organizations");
}

export async function approveOrganization(orgId: string): Promise<boolean> {
  try {
    const response = await authenticatedPost(ADMIN_ENDPOINTS.APPROVE_ORGANIZATION(orgId), {});
    return response.success;
  } catch (error) {
    logger.error("Failed to approve organization", error);
    return false;
  }
}

export async function verifyOrganization(orgId: string): Promise<boolean> {
  try {
    const response = await authenticatedPost(ADMIN_ENDPOINTS.VERIFY_ORGANIZATION(orgId), {});
    return response.success;
  } catch (error) {
    logger.error("Failed to verify organization", error);
    return false;
  }
}

export async function unverifyOrganization(orgId: string): Promise<boolean> {
  try {
    const response = await authenticatedPost(ADMIN_ENDPOINTS.UNVERIFY_ORGANIZATION(orgId), {});
    return response.success;
  } catch (error) {
    logger.error("Failed to unverify organization", error);
    return false;
  }
}

export function listAccounts(params: {
  page?: number;
  size?: number;
  type?: string;
  status?: string;
  search?: string;
} = {}): Promise<AdminPage<AdminAccount>> {
  const qs = new URLSearchParams();
  qs.set("page", String(params.page ?? 0));
  qs.set("size", String(params.size ?? 25));
  if (params.type) qs.set("type", params.type);
  if (params.status) qs.set("status", params.status);
  if (params.search) qs.set("search", params.search);
  return getAdminPage(`${ADMIN_ENDPOINTS.ACCOUNTS}?${qs.toString()}`, "accounts");
}

export async function updateAccountStatus(
  accountId: string,
  status: "ACTIVE" | "PENDING" | "LOCKED"
): Promise<{ success: boolean; message?: string }> {
  try {
    const response = await authenticatedPost(ADMIN_ENDPOINTS.ACCOUNT_STATUS(accountId), { status });
    return { success: response.success, message: response.message };
  } catch (error) {
    logger.error("Failed to update account status", error);
    return { success: false, message: "Failed to update account status" };
  }
}

export async function deleteAccount(accountId: string): Promise<{ success: boolean; message?: string }> {
  try {
    const response = await authenticatedDelete(ADMIN_ENDPOINTS.DELETE_ACCOUNT(accountId));
    return { success: response.success, message: response.message };
  } catch (error) {
    logger.error("Failed to delete account", error);
    return { success: false, message: "Failed to delete account" };
  }
}

export function listSubscriptions(params: {
  page?: number;
  size?: number;
  status?: string;
} = {}): Promise<AdminPage<AdminSubscription>> {
  const qs = new URLSearchParams();
  qs.set("page", String(params.page ?? 0));
  qs.set("size", String(params.size ?? 25));
  if (params.status) qs.set("status", params.status);
  return getAdminPage(`${ADMIN_ENDPOINTS.SUBSCRIPTIONS}?${qs.toString()}`, "subscriptions");
}

export function listAdminRfqs(params: {
  page?: number;
  size?: number;
  status?: string;
} = {}): Promise<AdminPage<AdminRfq>> {
  const qs = new URLSearchParams();
  qs.set("page", String(params.page ?? 0));
  qs.set("size", String(params.size ?? 25));
  if (params.status) qs.set("status", params.status);
  return getAdminPage(`${ADMIN_ENDPOINTS.RFQS}?${qs.toString()}`, "RFQs");
}

export async function updateAdminRfqStatus(rfqId: string, status: string): Promise<boolean> {
  try {
    const response = await authenticatedPost(ADMIN_ENDPOINTS.RFQ_STATUS(rfqId), { status });
    return response.success;
  } catch (error) {
    logger.error("Failed to update RFQ status", error);
    return false;
  }
}

export async function deleteAdminRfq(rfqId: string): Promise<boolean> {
  try {
    const response = await authenticatedDelete(ADMIN_ENDPOINTS.DELETE_RFQ(rfqId));
    return response.success;
  } catch (error) {
    logger.error("Failed to delete RFQ", error);
    return false;
  }
}

export function listAdminPosts(page: number = 0, size: number = 25): Promise<AdminPage<AdminPost>> {
  return getAdminPage(`${ADMIN_ENDPOINTS.POSTS}?page=${page}&size=${size}`, "posts");
}

export async function deleteAdminPost(postId: string): Promise<boolean> {
  try {
    const response = await authenticatedDelete(ADMIN_ENDPOINTS.DELETE_POST(postId));
    return response.success;
  } catch (error) {
    logger.error("Failed to delete post", error);
    return false;
  }
}

export function listAdminEvents(page: number = 0, size: number = 25): Promise<AdminPage<AdminEvent>> {
  return getAdminPage(`${ADMIN_ENDPOINTS.EVENTS}?page=${page}&size=${size}`, "events");
}

export async function deleteAdminEvent(eventId: string): Promise<boolean> {
  try {
    const response = await authenticatedDelete(ADMIN_ENDPOINTS.DELETE_EVENT(eventId));
    return response.success;
  } catch (error) {
    logger.error("Failed to delete event", error);
    return false;
  }
}

export function listContactMessages(
  page: number = 0,
  unreadOnly: boolean = false
): Promise<AdminPage<ContactMessage>> {
  return getAdminPage(
    `${ADMIN_ENDPOINTS.CONTACT_MESSAGES}?page=${page}&unreadOnly=${unreadOnly}`,
    "contact messages"
  );
}

export async function markContactMessageRead(messageId: string): Promise<boolean> {
  try {
    const response = await authenticatedPost(ADMIN_ENDPOINTS.MARK_CONTACT_READ(messageId), {});
    return response.success;
  } catch (error) {
    logger.error("Failed to mark contact message as read", error);
    return false;
  }
}

export async function deleteContactMessage(messageId: string): Promise<boolean> {
  try {
    const response = await authenticatedDelete(ADMIN_ENDPOINTS.DELETE_CONTACT_MESSAGE(messageId));
    return response.success;
  } catch (error) {
    logger.error("Failed to delete contact message", error);
    return false;
  }
}

export function listAllConversations(page: number = 0): Promise<AdminPage<Conversation>> {
  return getAdminPage(`${ADMIN_ENDPOINTS.CONVERSATIONS}?page=${page}`, "conversations");
}