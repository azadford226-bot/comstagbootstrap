import { authenticatedGet, authenticatedPost } from "./api-client";
import { logger } from "@/lib/logger";


const ADMIN_ENDPOINTS = {
  STATS: "/v1/admin/stats",
  ORGANIZATIONS: "/v1/admin/organizations",
  PENDING_ORGANIZATIONS: "/v1/admin/organizations/pending",
  APPROVE_ORGANIZATION: (orgId: string) => `/v1/admin/organizations/${orgId}/approve`,
  CONTACT_MESSAGES: "/v1/admin/contact-messages",
  MARK_CONTACT_READ: (messageId: string) => `/v1/admin/contact-messages/${messageId}/read`,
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

export interface Organization {
  id: string;
  displayName: string;
  website: string;
  industry: { id: number; name: string };
  established: string;
  size: string;
  approved: boolean;
  whoWeAre?: string;
  whatWeDo?: string;
  country?: string;
  state?: string;
  city?: string;
  createdAt: string;
  updatedAt: string;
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
    const response = await authenticatedGet<AdminStats>(
      `${ADMIN_ENDPOINTS.STATS}`
    );
    return response.success && response.data ? response.data : null;
  } catch (error) {
    logger.error("Failed to fetch admin stats", error);
    return null;
  }
}

interface AdminPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
}

// Backend admin lists return PageResult: { items, page, size, totalItems, totalPages }.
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
    const response = await authenticatedPost(
      `${ADMIN_ENDPOINTS.APPROVE_ORGANIZATION(orgId)}`,
      {}
    );
    return response.success;
  } catch (error) {
    logger.error("Failed to approve organization", error);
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
    const response = await authenticatedPost(
      `${ADMIN_ENDPOINTS.MARK_CONTACT_READ(messageId)}`,
      {}
    );
    return response.success;
  } catch (error) {
    logger.error("Failed to mark contact message as read", error);
    return false;
  }
}

export function listAllConversations(page: number = 0): Promise<AdminPage<Conversation>> {
  return getAdminPage(`${ADMIN_ENDPOINTS.CONVERSATIONS}?page=${page}`, "conversations");
}