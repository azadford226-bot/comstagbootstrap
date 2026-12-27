"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import {
  getAdminOverview,
  listOrganizations,
  listPendingOrganizations,
  approveOrganization,
  verifyOrganization,
  unverifyOrganization,
  listAccounts,
  updateAccountStatus,
  deleteAccount,
  listSubscriptions,
  listAdminRfqs,
  updateAdminRfqStatus,
  deleteAdminRfq,
  listAdminPosts,
  deleteAdminPost,
  listAdminEvents,
  deleteAdminEvent,
  listAllConversations,
  listContactMessages,
  markContactMessageRead,
  deleteContactMessage,
  type AdminOverview,
  type Organization,
  type AdminAccount,
  type AdminSubscription,
  type AdminRfq,
  type AdminPost,
  type AdminEvent,
  type Conversation,
  type ContactMessage,
} from "@/lib/api/admin";
import { logger } from "@/lib/logger";
import {
  Building2,
  Users,
  Mail,
  MessageSquare,
  CheckCircle,
  Eye,
  EyeOff,
  ExternalLink,
  RefreshCw,
  Activity,
  Shield,
  CreditCard,
  FileText,
  Calendar,
  Trash2,
  Lock,
  Unlock,
  BadgeCheck,
  Search,
  DollarSign,
  Newspaper,
} from "lucide-react";
import Button from "@/components/atoms/button";
import DevAutoLoginHelper from "@/components/dev-auto-login-helper";

type AdminTab =
  | "overview"
  | "organizations"
  | "accounts"
  | "subscriptions"
  | "rfqs"
  | "content"
  | "conversations"
  | "messages";

function formatDate(value?: string) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function StatusBadge({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const style =
    s === "active" || s === "open" || s === "approved"
      ? "bg-emerald-100 text-emerald-800"
      : s === "trialing"
      ? "bg-blue-100 text-blue-800"
      : s === "pending" || s === "past_due" || s === "awarded"
      ? "bg-amber-100 text-amber-800"
      : s === "locked" || s === "canceled" || s === "cancelled" || s === "unpaid"
      ? "bg-red-100 text-red-800"
      : "bg-gray-100 text-gray-700";

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${style}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth(true);

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<AdminOverview | null>(null);

  // Organizations
  const [orgView, setOrgView] = useState<"pending" | "all">("pending");
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [orgSearch, setOrgSearch] = useState("");

  // Accounts
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [accountTypeFilter, setAccountTypeFilter] = useState("");
  const [accountStatusFilter, setAccountStatusFilter] = useState("");
  const [accountSearch, setAccountSearch] = useState("");
  const [debouncedAccountSearch, setDebouncedAccountSearch] = useState("");

  // Pagination shared across active tab
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedAccountSearch(accountSearch);
      setCurrentPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [accountSearch]);

  // Subscriptions
  const [subscriptions, setSubscriptions] = useState<AdminSubscription[]>([]);
  const [subStatusFilter, setSubStatusFilter] = useState("");

  // RFQs
  const [rfqs, setRfqs] = useState<AdminRfq[]>([]);
  const [rfqStatusFilter, setRfqStatusFilter] = useState("");

  // Content moderation
  const [contentView, setContentView] = useState<"posts" | "events">("posts");
  const [posts, setPosts] = useState<AdminPost[]>([]);
  const [events, setEvents] = useState<AdminEvent[]>([]);

  // Conversations & Contact Messages
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && user?.userType !== "ADMIN") {
      router.push("/dashboard");
    }
  }, [isAuthenticated, user, router]);

  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const overviewData = await getAdminOverview();
      if (overviewData) setOverview(overviewData);

      if (activeTab === "organizations") {
        const res =
          orgView === "pending"
            ? await listPendingOrganizations(currentPage)
            : await listOrganizations(currentPage);
        setOrganizations(res.content || []);
        setTotalPages(Math.max(1, res.totalPages || 1));
      } else if (activeTab === "accounts") {
        const res = await listAccounts({
          page: currentPage,
          size: 25,
          type: accountTypeFilter || undefined,
          status: accountStatusFilter || undefined,
          search: debouncedAccountSearch || undefined,
        });
        setAccounts(res.content || []);
        setTotalPages(Math.max(1, res.totalPages || 1));
      } else if (activeTab === "subscriptions") {
        const res = await listSubscriptions({
          page: currentPage,
          size: 25,
          status: subStatusFilter || undefined,
        });
        setSubscriptions(res.content || []);
        setTotalPages(Math.max(1, res.totalPages || 1));
      } else if (activeTab === "rfqs") {
        const res = await listAdminRfqs({
          page: currentPage,
          size: 25,
          status: rfqStatusFilter || undefined,
        });
        setRfqs(res.content || []);
        setTotalPages(Math.max(1, res.totalPages || 1));
      } else if (activeTab === "content") {
        if (contentView === "posts") {
          const res = await listAdminPosts(currentPage, 25);
          setPosts(res.content || []);
          setTotalPages(Math.max(1, res.totalPages || 1));
        } else {
          const res = await listAdminEvents(currentPage, 25);
          setEvents(res.content || []);
          setTotalPages(Math.max(1, res.totalPages || 1));
        }
      } else if (activeTab === "conversations") {
        const res = await listAllConversations(currentPage);
        setConversations(res.content || []);
        setTotalPages(Math.max(1, res.totalPages || 1));
      } else if (activeTab === "messages") {
        const res = await listContactMessages(currentPage, unreadOnly);
        setContactMessages(res.content || []);
        setTotalPages(Math.max(1, res.totalPages || 1));
      }
    } catch (err) {
      logger.error("Error loading admin dashboard data", err);
      setError("Failed to load dashboard data. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [
    activeTab,
    currentPage,
    orgView,
    accountTypeFilter,
    accountStatusFilter,
    debouncedAccountSearch,
    subStatusFilter,
    rfqStatusFilter,
    contentView,
    unreadOnly,
  ]);

  useEffect(() => {
    if (isAuthenticated && user?.userType === "ADMIN") {
      loadDashboardData();
    }
  }, [isAuthenticated, user, loadDashboardData]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleApproveOrganization = async (orgId: string) => {
    setBusyId(orgId);
    setError(null);
    const ok = await approveOrganization(orgId);
    if (ok) {
      showNotice("Organization approved and activated.");
      await loadDashboardData();
    } else {
      setError("Failed to approve organization.");
    }
    setBusyId(null);
  };

  const handleToggleVerify = async (org: Organization) => {
    setBusyId(org.id);
    setError(null);
    const ok = org.verified
      ? await unverifyOrganization(org.id)
      : await verifyOrganization(org.id);
    if (ok) {
      showNotice(org.verified ? "Verification badge removed." : "Organization verified.");
      await loadDashboardData();
    } else {
      setError("Failed to update organization verification.");
    }
    setBusyId(null);
  };

  const handleAccountStatus = async (account: AdminAccount, nextStatus: "ACTIVE" | "LOCKED") => {
    setBusyId(account.id);
    setError(null);
    const res = await updateAccountStatus(account.id, nextStatus);
    if (res.success) {
      showNotice(`Account ${account.email} set to ${nextStatus}.`);
      await loadDashboardData();
    } else {
      setError(res.message || "Failed to update account status.");
    }
    setBusyId(null);
  };

  const handleDeleteAccount = async (account: AdminAccount) => {
    if (!window.confirm(`Permanently delete account ${account.displayName} (${account.email})? This cannot be undone.`)) {
      return;
    }
    setBusyId(account.id);
    setError(null);
    const res = await deleteAccount(account.id);
    if (res.success) {
      showNotice(`Deleted account ${account.email}.`);
      await loadDashboardData();
    } else {
      setError(res.message || "Failed to delete account.");
    }
    setBusyId(null);
  };

  const handleRfqStatus = async (rfqId: string, status: string) => {
    setBusyId(rfqId);
    setError(null);
    const ok = await updateAdminRfqStatus(rfqId, status);
    if (ok) {
      showNotice(`RFQ status updated to ${status}.`);
      await loadDashboardData();
    } else {
      setError("Failed to update RFQ status.");
    }
    setBusyId(null);
  };

  const handleDeleteRfq = async (rfqId: string, title: string) => {
    if (!window.confirm(`Delete RFQ "${title}"?`)) return;
    setBusyId(rfqId);
    const ok = await deleteAdminRfq(rfqId);
    if (ok) {
      showNotice("RFQ deleted.");
      await loadDashboardData();
    } else {
      setError("Failed to delete RFQ.");
    }
    setBusyId(null);
  };

  const handleDeletePost = async (postId: string) => {
    if (!window.confirm("Delete this post?")) return;
    setBusyId(postId);
    const ok = await deleteAdminPost(postId);
    if (ok) {
      showNotice("Post deleted.");
      await loadDashboardData();
    } else {
      setError("Failed to delete post.");
    }
    setBusyId(null);
  };

  const handleDeleteEvent = async (eventId: string, title: string) => {
    if (!window.confirm(`Delete event "${title}"?`)) return;
    setBusyId(eventId);
    const ok = await deleteAdminEvent(eventId);
    if (ok) {
      showNotice("Event deleted.");
      await loadDashboardData();
    } else {
      setError("Failed to delete event.");
    }
    setBusyId(null);
  };

  const handleMarkMessageRead = async (messageId: string) => {
    setBusyId(messageId);
    const ok = await markContactMessageRead(messageId);
    if (ok) {
      setContactMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, read: true } : m))
      );
      const ov = await getAdminOverview();
      if (ov) setOverview(ov);
    }
    setBusyId(null);
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!window.confirm("Delete this contact message?")) return;
    setBusyId(messageId);
    const ok = await deleteContactMessage(messageId);
    if (ok) {
      showNotice("Contact message deleted.");
      await loadDashboardData();
    } else {
      setError("Failed to delete contact message.");
    }
    setBusyId(null);
  };

  if (!isAuthenticated || user?.userType !== "ADMIN") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-600">Loading admin console...</p>
      </div>
    );
  }

  const filteredOrganizations = organizations.filter((org) => {
    if (!orgSearch.trim()) return true;
    const q = orgSearch.toLowerCase();
    return (
      org.displayName?.toLowerCase().includes(q) ||
      org.website?.toLowerCase().includes(q) ||
      org.industry?.name?.toLowerCase().includes(q)
    );
  });

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "overview", label: "Overview", icon: <Activity className="w-4 h-4" /> },
    {
      id: "organizations",
      label: "Organizations",
      icon: <Building2 className="w-4 h-4" />,
      badge: overview?.pendingOrganizations || 0,
    },
    { id: "accounts", label: "Accounts", icon: <Users className="w-4 h-4" /> },
    { id: "subscriptions", label: "Subscriptions", icon: <CreditCard className="w-4 h-4" /> },
    { id: "rfqs", label: "RFQs", icon: <FileText className="w-4 h-4" /> },
    { id: "content", label: "Posts & Events", icon: <Newspaper className="w-4 h-4" /> },
    { id: "conversations", label: "Conversations", icon: <MessageSquare className="w-4 h-4" /> },
    {
      id: "messages",
      label: "Contact Inbox",
      icon: <Mail className="w-4 h-4" />,
      badge: overview?.unreadContactMessages || 0,
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <DevAutoLoginHelper />

      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-primary/10 rounded-xl">
                <Shield className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Admin Control Center</h1>
                <p className="text-sm text-gray-600">
                  Manage organizations, accounts, Stripe subscriptions, RFQs, content, and support inbox
                </p>
              </div>
            </div>
            <Button
              onClick={loadDashboardData}
              disabled={isLoading}
              className="flex items-center gap-2 bg-primary hover:bg-primary-dark"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-6 text-sm">
            {error}
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg mb-6 text-sm">
            {notice}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 mb-6 overflow-x-auto">
          <nav className="flex min-w-max border-b border-gray-200 bg-gray-50/70">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setCurrentPage(0);
                }}
                className={`py-3.5 px-5 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? "border-primary text-primary bg-white"
                    : "border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300"
                }`}
              >
                <span className="flex items-center gap-2">
                  {tab.icon}
                  {tab.label}
                  {tab.badge ? (
                    <span className="bg-red-500 text-white text-xs px-2 py-0.5 rounded-full font-semibold">
                      {tab.badge}
                    </span>
                  ) : null}
                </span>
              </button>
            ))}
          </nav>
        </div>

        {/* OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <StatCard
                title="Organizations"
                value={overview?.totalOrganizations ?? 0}
                subtitle={`${overview?.pendingOrganizations ?? 0} pending approval`}
                icon={<Building2 className="w-5 h-5" />}
                color="blue"
                onClick={() => setActiveTab("organizations")}
              />
              <StatCard
                title="Active + Trialing Plans"
                value={(overview?.activeSubscriptions ?? 0) + (overview?.trialingSubscriptions ?? 0)}
                subtitle={`${overview?.trialingSubscriptions ?? 0} in 90-day trial · ${overview?.activeSubscriptions ?? 0} paid`}
                icon={<CreditCard className="w-5 h-5" />}
                color="green"
                onClick={() => setActiveTab("subscriptions")}
              />
              <StatCard
                title="Estimated MRR"
                value={`$${(overview?.estimatedMrrUsd ?? 0).toLocaleString()}`}
                subtitle={`$${overview?.monthlyPriceUsd ?? 49}/mo after ${overview?.trialDays ?? 90}-day trial`}
                icon={<DollarSign className="w-5 h-5" />}
                color="indigo"
                onClick={() => setActiveTab("subscriptions")}
              />
              <StatCard
                title="Unread Support Inbox"
                value={overview?.unreadContactMessages ?? 0}
                subtitle={`${overview?.totalContactMessages ?? 0} total messages`}
                icon={<Mail className="w-5 h-5" />}
                color="red"
                onClick={() => setActiveTab("messages")}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <StatCard
                title="Open RFQs"
                value={overview?.openRfqs ?? 0}
                subtitle={`${overview?.totalRfqs ?? 0} total RFQs`}
                icon={<FileText className="w-5 h-5" />}
                color="yellow"
                onClick={() => setActiveTab("rfqs")}
              />
              <StatCard
                title="Posts & Events"
                value={(overview?.totalPosts ?? 0) + (overview?.totalEvents ?? 0)}
                subtitle={`${overview?.totalPosts ?? 0} posts · ${overview?.totalEvents ?? 0} events`}
                icon={<Calendar className="w-5 h-5" />}
                color="purple"
                onClick={() => setActiveTab("content")}
              />
              <StatCard
                title="Consumers & Admins"
                value={(overview?.totalConsumers ?? 0) + (overview?.totalAdmins ?? 0)}
                subtitle={`${overview?.totalConsumers ?? 0} consumers · ${overview?.totalAdmins ?? 0} admins`}
                icon={<Users className="w-5 h-5" />}
                color="gray"
                onClick={() => setActiveTab("accounts")}
              />
              <StatCard
                title="Conversations"
                value={overview?.totalConversations ?? 0}
                subtitle={overview?.stripeConfigured ? "Stripe billing active" : "Stripe keys not configured"}
                icon={<MessageSquare className="w-5 h-5" />}
                color="blue"
                onClick={() => setActiveTab("conversations")}
              />
            </div>
          </div>
        )}

        {/* ORGANIZATIONS TAB */}
        {activeTab === "organizations" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOrgView("pending")}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${
                    orgView === "pending" ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Pending Approval ({overview?.pendingOrganizations ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setOrgView("all")}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${
                    orgView === "all" ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  All Organizations ({overview?.totalOrganizations ?? 0})
                </button>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orgSearch}
                  onChange={(e) => setOrgSearch(e.target.value)}
                  placeholder="Search organizations..."
                  className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm w-64"
                />
              </div>
            </div>

            {isLoading ? (
              <LoadingState label="Loading organizations..." />
            ) : filteredOrganizations.length === 0 ? (
              <EmptyState icon={<Building2 className="w-10 h-10" />} label="No organizations match your filter." />
            ) : (
              <div className="space-y-4">
                {filteredOrganizations.map((org) => (
                  <div
                    key={org.id}
                    className="border border-gray-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-gray-300 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-gray-900">{org.displayName}</h3>
                        <StatusBadge status={org.approved ? "approved" : "pending"} />
                        {org.verified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            <BadgeCheck className="w-3.5 h-3.5" /> Verified
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
                        {org.industry?.name && <span>Industry: {org.industry.name}</span>}
                        {org.size && <span>Size: {org.size}</span>}
                        {org.city && (
                          <span>
                            Location: {org.city}
                            {org.country ? `, ${org.country}` : ""}
                          </span>
                        )}
                        <span>Registered: {formatDate(org.createdAt)}</span>
                      </div>
                      {org.website && (
                        <a
                          href={org.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {org.website}
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/organization/${org.id}`}
                        className="px-3 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                      >
                        View Profile
                      </Link>
                      {!org.approved && (
                        <button
                          type="button"
                          onClick={() => handleApproveOrganization(org.id)}
                          disabled={busyId === org.id}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle className="w-4 h-4" />
                          Approve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleVerify(org)}
                        disabled={busyId === org.id}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        <BadgeCheck className="w-4 h-4" />
                        {org.verified ? "Unverify" : "Verify"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ACCOUNTS TAB */}
        {activeTab === "accounts" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={accountSearch}
                  onChange={(e) => setAccountSearch(e.target.value)}
                  placeholder="Search by name or email..."
                  className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm w-full"
                />
              </div>
              <select
                value={accountTypeFilter}
                onChange={(e) => setAccountTypeFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="">All Types</option>
                <option value="ORG">Organizations</option>
                <option value="CONSUMER">Consumers</option>
                <option value="ADMIN">Admins</option>
              </select>
              <select
                value={accountStatusFilter}
                onChange={(e) => setAccountStatusFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="PENDING">Pending</option>
                <option value="LOCKED">Locked</option>
              </select>
            </div>

            {isLoading ? (
              <LoadingState label="Loading accounts..." />
            ) : accounts.length === 0 ? (
              <EmptyState icon={<Users className="w-10 h-10" />} label="No accounts found." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 text-gray-600 uppercase text-xs border-b">
                    <tr>
                      <th className="py-3 px-4">Account</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Email Verified</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-gray-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-gray-900">{acc.displayName}</div>
                          <div className="text-xs text-gray-500">{acc.email}</div>
                        </td>
                        <td className="py-3 px-4 font-medium">{acc.type}</td>
                        <td className="py-3 px-4">
                          <StatusBadge status={acc.status} />
                        </td>
                        <td className="py-3 px-4">{acc.emailVerified ? "Yes" : "No"}</td>
                        <td className="py-3 px-4 text-gray-500">{formatDate(acc.createdAt)}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {acc.status === "LOCKED" || acc.status === "PENDING" ? (
                              <button
                                type="button"
                                onClick={() => handleAccountStatus(acc, "ACTIVE")}
                                disabled={busyId === acc.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-medium"
                              >
                                <Unlock className="w-3.5 h-3.5" /> Activate
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAccountStatus(acc, "LOCKED")}
                                disabled={busyId === acc.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-amber-300 text-amber-700 hover:bg-amber-50 text-xs font-medium"
                              >
                                <Lock className="w-3.5 h-3.5" /> Lock
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteAccount(acc)}
                              disabled={busyId === acc.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUBSCRIPTIONS TAB */}
        {activeTab === "subscriptions" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Stripe Subscriptions</h2>
                <p className="text-sm text-gray-600">
                  90-day (3-month) free trial, then ${overview?.monthlyPriceUsd ?? 49} USD/month per organization
                </p>
              </div>
              <select
                value={subStatusFilter}
                onChange={(e) => setSubStatusFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="">All Statuses</option>
                <option value="trialing">Trialing (3-month free)</option>
                <option value="active">Active ($49/mo)</option>
                <option value="past_due">Past Due</option>
                <option value="canceled">Canceled</option>
              </select>
            </div>

            {isLoading ? (
              <LoadingState label="Loading subscriptions..." />
            ) : subscriptions.length === 0 ? (
              <EmptyState icon={<CreditCard className="w-10 h-10" />} label="No subscriptions found." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 text-gray-600 uppercase text-xs border-b">
                    <tr>
                      <th className="py-3 px-4">Organization</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Trial Ends</th>
                      <th className="py-3 px-4">Current Period Ends</th>
                      <th className="py-3 px-4">Cancel at Period End</th>
                      <th className="py-3 px-4">Stripe Customer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {subscriptions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-gray-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-gray-900">{sub.organizationName}</div>
                          <div className="text-xs text-gray-500">{sub.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={sub.status} />
                        </td>
                        <td className="py-3 px-4 text-gray-600">{formatDate(sub.trialEndsAt)}</td>
                        <td className="py-3 px-4 text-gray-600">{formatDate(sub.currentPeriodEndsAt)}</td>
                        <td className="py-3 px-4">{sub.cancelAtPeriodEnd ? "Yes" : "No"}</td>
                        <td className="py-3 px-4 font-mono text-xs text-gray-500">{sub.stripeCustomerId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* RFQS TAB */}
        {activeTab === "rfqs" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <h2 className="text-xl font-bold text-gray-900">RFQ Management</h2>
              <select
                value={rfqStatusFilter}
                onChange={(e) => setRfqStatusFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="">All Statuses</option>
                <option value="OPEN">Open</option>
                <option value="AWARDED">Awarded</option>
                <option value="CLOSED">Closed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            {isLoading ? (
              <LoadingState label="Loading RFQs..." />
            ) : rfqs.length === 0 ? (
              <EmptyState icon={<FileText className="w-10 h-10" />} label="No RFQs found." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 text-gray-600 uppercase text-xs border-b">
                    <tr>
                      <th className="py-3 px-4">RFQ Title</th>
                      <th className="py-3 px-4">Organization</th>
                      <th className="py-3 px-4">Budget</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rfqs.map((rfq) => (
                      <tr key={rfq.id} className="hover:bg-gray-50">
                        <td className="py-3 px-4">
                          <Link href={`/rfq/${rfq.id}`} className="font-medium text-primary hover:underline">
                            {rfq.title}
                          </Link>
                          {rfq.category && <div className="text-xs text-gray-500">{rfq.category}</div>}
                        </td>
                        <td className="py-3 px-4 text-gray-700">{rfq.organizationName}</td>
                        <td className="py-3 px-4 text-gray-700">
                          {rfq.budget ? `${rfq.budgetCurrency || "USD"} ${rfq.budget.toLocaleString()}` : "—"}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={rfq.status} />
                        </td>
                        <td className="py-3 px-4 text-gray-500">{formatDate(rfq.createdAt)}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {rfq.status === "OPEN" ? (
                              <button
                                type="button"
                                onClick={() => handleRfqStatus(rfq.id, "CLOSED")}
                                disabled={busyId === rfq.id}
                                className="px-2.5 py-1.5 rounded border border-amber-300 text-amber-700 hover:bg-amber-50 text-xs font-medium"
                              >
                                Close
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRfqStatus(rfq.id, "OPEN")}
                                disabled={busyId === rfq.id}
                                className="px-2.5 py-1.5 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-medium"
                              >
                                Reopen
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteRfq(rfq.id, rfq.title)}
                              disabled={busyId === rfq.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* CONTENT MODERATION TAB */}
        {activeTab === "content" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center gap-2 mb-6">
              <button
                type="button"
                onClick={() => setContentView("posts")}
                className={`px-4 py-2 rounded-lg text-sm font-medium ${
                  contentView === "posts" ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                Posts ({overview?.totalPosts ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setContentView("events")}
                className={`px-4 py-2 rounded-lg text-sm font-medium ${
                  contentView === "events" ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                Events ({overview?.totalEvents ?? 0})
              </button>
            </div>

            {isLoading ? (
              <LoadingState label={`Loading ${contentView}...`} />
            ) : contentView === "posts" ? (
              posts.length === 0 ? (
                <EmptyState icon={<Newspaper className="w-10 h-10" />} label="No posts found." />
              ) : (
                <div className="space-y-3">
                  {posts.map((post) => (
                    <div key={post.id} className="border border-gray-200 rounded-lg p-4 flex items-start justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold text-gray-900">{post.organizationName}</div>
                        <p className="text-sm text-gray-700 mt-1 line-clamp-3 whitespace-pre-wrap">{post.body}</p>
                        <div className="text-xs text-gray-500 mt-2 flex gap-4">
                          <span>{post.reactionsCount} reactions</span>
                          <span>{post.commentsCount} comments</span>
                          <span>{post.views} views</span>
                          <span>{formatDate(post.createdAt)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        disabled={busyId === post.id}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : events.length === 0 ? (
              <EmptyState icon={<Calendar className="w-10 h-10" />} label="No events found." />
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div key={ev.id} className="border border-gray-200 rounded-lg p-4 flex items-center justify-between gap-4">
                    <div>
                      <Link href={`/event/${ev.id}`} className="font-semibold text-primary hover:underline">
                        {ev.title}
                      </Link>
                      <div className="text-xs text-gray-500 mt-1 flex flex-wrap gap-4">
                        <span>Host: {ev.organizationName}</span>
                        <span>Mode: {ev.mode}</span>
                        <span>Start: {formatDate(ev.startAt)}</span>
                        <span>{ev.registeredCount} registered</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(ev.id, ev.title)}
                      disabled={busyId === ev.id}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CONVERSATIONS TAB */}
        {activeTab === "conversations" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Platform Conversations</h2>
            {isLoading ? (
              <LoadingState label="Loading conversations..." />
            ) : conversations.length === 0 ? (
              <EmptyState icon={<MessageSquare className="w-10 h-10" />} label="No conversations yet." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 text-gray-600 uppercase text-xs border-b">
                    <tr>
                      <th className="py-3 px-4">Conversation ID</th>
                      <th className="py-3 px-4">Participant 1</th>
                      <th className="py-3 px-4">Participant 2</th>
                      <th className="py-3 px-4">Last Activity</th>
                      <th className="py-3 px-4">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {conversations.map((conv) => (
                      <tr key={conv.id} className="hover:bg-gray-50">
                        <td className="py-3 px-4 font-mono text-xs">{conv.id}</td>
                        <td className="py-3 px-4 font-mono text-xs">{conv.participant1Id}</td>
                        <td className="py-3 px-4 font-mono text-xs">{conv.participant2Id}</td>
                        <td className="py-3 px-4 text-gray-600">{formatDate(conv.lastMessageTime)}</td>
                        <td className="py-3 px-4 text-gray-500">{formatDate(conv.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* CONTACT MESSAGES TAB */}
        {activeTab === "messages" && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-900">Contact & Support Inbox</h2>
              <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                  className="rounded"
                />
                Unread only
              </label>
            </div>
            {isLoading ? (
              <LoadingState label="Loading messages..." />
            ) : contactMessages.length === 0 ? (
              <EmptyState icon={<Mail className="w-10 h-10" />} label={unreadOnly ? "No unread messages." : "No contact messages."} />
            ) : (
              <div className="space-y-4">
                {contactMessages.map((message) => (
                  <div
                    key={message.id}
                    className={`border rounded-xl p-5 ${
                      message.read ? "border-gray-200 bg-gray-50" : "border-blue-300 bg-blue-50/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-gray-900">{message.subject}</h3>
                          {!message.read && (
                            <span className="bg-blue-600 text-white text-xs px-2 py-0.5 rounded-full">New</span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600 mt-1">
                          From <span className="font-medium">{message.name}</span> (
                          <a href={`mailto:${message.email}`} className="text-primary hover:underline">
                            {message.email}
                          </a>
                          ) · {new Date(message.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!message.read ? (
                          <button
                            type="button"
                            onClick={() => handleMarkMessageRead(message.id)}
                            disabled={busyId === message.id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-medium hover:bg-primary-dark"
                          >
                            <Eye className="w-3.5 h-3.5" /> Mark Read
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-gray-500 px-2">
                            <EyeOff className="w-3.5 h-3.5" /> Read
                          </span>
                        )}
                        <a
                          href={`mailto:${message.email}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`}
                          className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-xs font-medium hover:bg-white"
                        >
                          Reply
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDeleteMessage(message.id)}
                          disabled={busyId === message.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                    <div className="p-4 bg-white rounded-lg border border-gray-200 text-sm text-gray-700 whitespace-pre-wrap">
                      {message.message}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Shared Pagination Controls for List Tabs */}
        {activeTab !== "overview" && totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm">
            <span className="text-gray-600">
              Page <span className="font-semibold text-gray-900">{currentPage + 1}</span> of{" "}
              <span className="font-semibold text-gray-900">{totalPages}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage === 0 || isLoading}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                className="px-3.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={currentPage + 1 >= totalPages || isLoading}
                onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
                className="px-3.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="text-center py-12">
      <RefreshCw className="w-7 h-7 animate-spin mx-auto text-gray-400" />
      <p className="text-gray-600 mt-3 text-sm">{label}</p>
    </div>
  );
}

function EmptyState({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="text-center py-12 text-gray-500">
      <div className="mx-auto w-fit text-gray-400 mb-3">{icon}</div>
      <p className="text-sm">{label}</p>
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: number | string;
  subtitle?: string;
  icon: React.ReactNode;
  color: "blue" | "green" | "yellow" | "red" | "purple" | "gray" | "indigo";
  onClick?: () => void;
}

function StatCard({ title, value, subtitle, icon, color, onClick }: StatCardProps) {
  const colorClasses = {
    blue: "bg-blue-600 text-white",
    green: "bg-emerald-600 text-white",
    yellow: "bg-amber-500 text-white",
    red: "bg-red-600 text-white",
    purple: "bg-purple-600 text-white",
    gray: "bg-gray-600 text-white",
    indigo: "bg-indigo-600 text-white",
  };

  const inner = (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{title}</p>
        <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
          {typeof value === "number" ? value.toLocaleString() : value}
        </p>
        {subtitle && <p className="text-xs text-gray-500 mt-1.5">{subtitle}</p>}
      </div>
      <div className={`${colorClasses[color]} p-3 rounded-xl shadow-sm shrink-0`}>{icon}</div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left bg-white rounded-xl shadow-sm p-5 border border-gray-200 hover:border-primary/40 hover:shadow-md transition-all"
      >
        {inner}
      </button>
    );
  }

  return <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-200">{inner}</div>;
}
