import { authenticatedGet, authenticatedPost } from "./api-client";
import { isDevMode } from "../dev-auth";

/** Keep session warm for online indicators (best-effort). */
export async function sendPresenceHeartbeat(): Promise<void> {
  await authenticatedPost("/v1/presence/heartbeat", {}).catch(() => {});
}

export async function sendTypingIndicator(conversationId: string, typing: boolean): Promise<void> {
  await authenticatedPost("/v1/presence/typing", {
    conversationId,
    typing,
  }).catch(() => {});
}

export interface PresenceInfo {
  online: boolean;
  lastSeen?: string;
}

export async function getPresenceStatus(
  userIds: string[]
): Promise<Record<string, PresenceInfo>> {
  if (isDevMode() || !userIds.length) return {};
  try {
    const validIds = userIds.filter(Boolean);
    if (!validIds.length) return {};
    const res = await authenticatedGet<Record<string, PresenceInfo>>(
      `/v1/presence/status?ids=${encodeURIComponent(validIds.join(","))}`
    );
    return res.data || {};
  } catch {
    return {};
  }
}
