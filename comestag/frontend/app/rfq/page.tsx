'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useToast } from "@/components/ui/toast"
import {
  FileText, Plus, ArrowLeft, Search, Clock, DollarSign,
  Users, CheckCircle, XCircle, Eye, Send, Building2, BadgeCheck,
  Calendar, Tag, Loader2, X, ChevronRight, Bell
} from 'lucide-react'
import { listRfqs, createRfq, type Rfq, type CreateRfqRequest } from '@/lib/api/rfq'
import {
  listRfqSubscriptions,
  createRfqSubscription,
  deleteRfqSubscription,
  type RfqSubscription,
} from '@/lib/api/rfq-subscriptions'
import { RfqCardSkeleton } from '@/components/ui/skeleton'
import { Upload, Paperclip, SlidersHorizontal } from 'lucide-react'
import { uploadPostMedia } from '@/lib/api/media'
import { getProfile, isOrganizationProfile, OrganizationProfile } from '@/lib/api/profile'
import { RfqStatusBadge } from '@/components/rfq/rfq-status-badge'
import { DEV_MOCK_PROFILE, isDevMode } from '@/lib/dev-auth'

const CATEGORIES = [
  'Software Development',
  'Cloud Services',
  'Consulting',
  'Data Analytics',
  'Cybersecurity',
  'Integration',
  'Support & Maintenance',
  'Training',
  'Other',
]

const RFQ_FILTER_PRESETS_KEY = 'comestag_rfq_filter_presets_v1'

type RfqFilterPreset = {
  id: string
  name: string
  filter: 'all' | 'mine' | 'available'
  statusFilter: string
  searchQuery: string
  budgetMin: string
  budgetMax: string
  deadlineFilter: '' | '7d' | '30d' | '90d'
}

function loadPresets(): RfqFilterPreset[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(RFQ_FILTER_PRESETS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as RfqFilterPreset[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function savePresets(presets: RfqFilterPreset[]) {
  try {
    localStorage.setItem(RFQ_FILTER_PRESETS_KEY, JSON.stringify(presets))
  } catch { /* ignore */ }
}

const INDUSTRIES = [
  'Technology',
  'Finance',
  'Healthcare',
  'Retail',
  'Manufacturing',
  'Education',
  'Marketing',
  'Logistics',
]

export default function RFQPage() {
  const router = useRouter()
  const { toast } = useToast()
  const [rfqs, setRfqs] = useState<Rfq[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [userProfile, setUserProfile] = useState<OrganizationProfile | null>(null)
  const [filter, setFilter] = useState<'all' | 'mine' | 'available'>('all')
  const [statusFilter, setStatusFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [budgetMin, setBudgetMin] = useState('')
  const [budgetMax, setBudgetMax] = useState('')
  const [deadlineFilter, setDeadlineFilter] = useState<'' | '7d' | '30d' | '90d'>('')
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [alertToast, setAlertToast] = useState('')
  const [rfqSubscriptions, setRfqSubscriptions] = useState<RfqSubscription[]>([])
  const [subKeyword, setSubKeyword] = useState('')
  const [subCategory, setSubCategory] = useState('')
  const [filterPresets, setFilterPresets] = useState<RfqFilterPreset[]>([])
  const [presetName, setPresetName] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilterPresets(loadPresets())
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: '',
    industry: '',
    budget: '',
    budgetCurrency: 'USD',
    deadline: '',
    requirements: '',
    visibility: 'PUBLIC',
    ndaRequired: false,
  })
  const [rfqMediaIds, setRfqMediaIds] = useState<string[]>([])
  const [uploadingRfqFiles, setUploadingRfqFiles] = useState(false)
  const [skillTags, setSkillTags] = useState<string[]>([])
  const [skillInput, setSkillInput] = useState('')

  const fetchRFQs = useCallback(async () => {
    setIsLoading(true)
    if (isDevMode()) {
      setRfqs([])
      setIsLoading(false)
      return
    }

    try {
      const result = await listRfqs({
        filter: filter,
        status: statusFilter || undefined,
        page: 0,
        size: 100,
      })

      if (result.success && result.data) {
        setRfqs(result.data.content || [])
      } else {
        console.error('Error fetching RFQs:', result.message)
      }
    } catch (error) {
      console.error('Error fetching RFQs:', error)
    }
    setIsLoading(false)
  }, [filter, statusFilter])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchRFQs()
      if (isDevMode()) {
        setUserProfile(DEV_MOCK_PROFILE)
        setRfqSubscriptions([])
        return
      }

      getProfile().then((res) => {
        if (res.success && res.data && isOrganizationProfile(res.data)) {
          setUserProfile(res.data);
        }
      }).catch(() => {});
      listRfqSubscriptions().then((res) => {
        if (res.success && Array.isArray(res.data)) setRfqSubscriptions(res.data)
      }).catch(() => {})
    }, 0)
    return () => clearTimeout(timer)
  }, [fetchRFQs])

  const handleCreate = async () => {
    if (!formData.title || !formData.description) return

    setIsCreating(true)
    try {
      const request: CreateRfqRequest = {
        title: formData.title,
        description: formData.description,
        category: formData.category || undefined,
        industryId: formData.industry ? parseInt(formData.industry) : undefined,
        budget: formData.budget ? parseFloat(formData.budget) : undefined,
        budgetCurrency: formData.budgetCurrency,
        deadline: formData.deadline ? new Date(formData.deadline).toISOString() : undefined,
        requirements: formData.requirements || undefined,
        visibility: formData.visibility,
        ndaRequired: formData.ndaRequired || undefined,
        mediaIds: rfqMediaIds.length > 0 ? rfqMediaIds : undefined,
        skillsTags: skillTags.length > 0 ? skillTags.join(', ') : undefined,
      }

      const result = await createRfq(request)

      if (result.success) {
        setShowCreateModal(false)
        setFormData({
          title: '',
          description: '',
          category: '',
          industry: '',
          budget: '',
          budgetCurrency: 'USD',
          deadline: '',
          requirements: '',
          visibility: 'PUBLIC',
          ndaRequired: false,
        })
        setRfqMediaIds([])
        setSkillTags([])
        setSkillInput('')
        await fetchRFQs()
      } else {
        console.error('Error creating RFQ:', result.message)
        toast(result.message || 'Failed to create RFQ', "error")
      }
    } catch (error) {
      console.error('Error creating RFQ:', error)
      toast('Failed to create RFQ', "error")
    }
    setIsCreating(false)
  }

  const [nowMs] = useState(() => Date.now());
  const computeMatchScore = (rfq: Rfq): number => {
    if (rfq.isOwner) return 0;
    let score = 50;
    if (userProfile?.industry?.name && rfq.category) {
      const ind = userProfile.industry.name.toLowerCase();
      const cat = rfq.category.toLowerCase();
      if (ind.includes(cat) || cat.includes(ind)) score += 25;
    }
    const tech = (userProfile?.techStack || '').toLowerCase();
    const skills = (rfq.skillsTags || '').toLowerCase();
    if (tech && skills) {
      const tTags = tech.split(',').map((s) => s.trim()).filter(Boolean);
      const rTags = skills.split(',').map((s) => s.trim()).filter(Boolean);
      const overlap = tTags.filter((t) => rTags.some((r) => r.includes(t) || t.includes(r))).length;
      score += Math.min(20, overlap * 7);
    }
    if (rfq.deadline) {
      const daysLeft = Math.max(0, (new Date(rfq.deadline).getTime() - nowMs) / 86400000);
      if (daysLeft > 0 && daysLeft < 14) score += 15;
      else if (daysLeft >= 14 && daysLeft < 60) score += 10;
    }
    if (rfq.status === "OPEN") score += 10;
    return Math.min(99, score);
  };

  const currentFilterSnapshot = useMemo(
    (): Omit<RfqFilterPreset, 'id' | 'name'> => ({
      filter,
      statusFilter,
      searchQuery,
      budgetMin,
      budgetMax,
      deadlineFilter,
    }),
    [filter, statusFilter, searchQuery, budgetMin, budgetMax, deadlineFilter]
  )

  const applyPreset = (p: RfqFilterPreset) => {
    setFilter(p.filter)
    setStatusFilter(p.statusFilter)
    setSearchQuery(p.searchQuery)
    setBudgetMin(p.budgetMin)
    setBudgetMax(p.budgetMax)
    setDeadlineFilter(p.deadlineFilter)
    setShowAdvancedFilters(!!(p.budgetMin || p.budgetMax || p.deadlineFilter))
  }

  const saveCurrentAsPreset = () => {
    const name = presetName.trim() || `Saved ${new Date().toLocaleString()}`
    const next: RfqFilterPreset = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
      name,
      ...currentFilterSnapshot,
    }
    const merged = [...filterPresets.filter((x) => x.name !== name), next]
    setFilterPresets(merged)
    savePresets(merged)
    setPresetName('')
    toast('Filter preset saved', 'success')
  }

  const removePreset = (id: string) => {
    const merged = filterPresets.filter((p) => p.id !== id)
    setFilterPresets(merged)
    savePresets(merged)
  }

  const filteredRFQs = rfqs.filter(rfq => {
    const q = searchQuery.toLowerCase();
    const skills = (rfq.skillsTags || '').toLowerCase();
    const matchesSearch = !searchQuery ||
      rfq.title.toLowerCase().includes(q) ||
      rfq.description.toLowerCase().includes(q) ||
      skills.includes(q);
    if (!matchesSearch) return false;

    if (budgetMin && rfq.budget != null && rfq.budget < parseFloat(budgetMin)) return false;
    if (budgetMax && rfq.budget != null && rfq.budget > parseFloat(budgetMax)) return false;

    if (deadlineFilter && rfq.deadline) {
      const deadlineDate = new Date(rfq.deadline);
      const now = new Date();
      const daysLeft = Math.ceil((deadlineDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const maxDays = deadlineFilter === '7d' ? 7 : deadlineFilter === '30d' ? 30 : 90;
      if (daysLeft > maxDays || daysLeft < 0) return false;
    }

    return true;
  })

  const formatCurrency = (amount: number | null, currency: string) => {
    if (!amount) return 'Budget not specified'
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
    }).format(amount)
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Link
                href="/dashboard"
                className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <div>
                <h1 className="text-xl font-bold text-gray-900">RFQ / RFP</h1>
                <p className="text-sm text-gray-500">Request for Quote & Proposals</p>
              </div>
            </div>
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700"
            >
              <Plus className="h-4 w-4" />
              Post RFQ
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-6">
          <div className="flex flex-col gap-4">
            {/* Tab Filters */}
            <div className="flex shrink-0 gap-2">
              {(['all', 'available', 'mine'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    filter === f
                      ? 'bg-primary text-white hover:bg-primary-dark'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {f === 'all' ? 'All RFQs' : f === 'available' ? 'Available' : 'My RFQs'}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center">
            {/* Search */}
            <div className="relative min-w-0 flex-1 md:min-w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search RFQs..."
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
              />
            </div>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
            >
              <option value="">All Status</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
              <option value="AWARDED">Awarded</option>
            </select>

            <span
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 shrink-0"
              title="Manage keyword/category alerts in Filters panel"
            >
              <Bell className="w-4 h-4 text-blue-500" />
              {rfqSubscriptions.length} alert{rfqSubscriptions.length === 1 ? '' : 's'}
            </span>

            <button
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors shrink-0 ${
                showAdvancedFilters
                  ? 'bg-primary/10 text-primary'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              Filters
              {(budgetMin || budgetMax || deadlineFilter) && (
                <span className="w-2 h-2 bg-primary rounded-full" />
              )}
            </button>
            </div>
          </div>

          {/* Saved filter presets (aligned to list filters + schema fields) */}
          <div className="mt-3 pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
            <span className="text-xs font-medium text-gray-500 shrink-0">Saved views</span>
            <div className="flex flex-wrap gap-2 flex-1">
              {filterPresets.length === 0 ? (
                <span className="text-xs text-gray-400">None yet — set filters and save below.</span>
              ) : (
                filterPresets.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200"
                  >
                    <button
                      type="button"
                      className="hover:underline"
                      onClick={() => applyPreset(p)}
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      className="p-0.5 rounded hover:bg-slate-200 text-slate-500"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => removePreset(p.id)}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Preset name"
                className="px-2 py-1 border border-gray-200 rounded-md text-xs w-36"
              />
              <button
                type="button"
                onClick={saveCurrentAsPreset}
                className="px-2 py-1 text-xs font-medium bg-primary-600 text-white rounded-md hover:bg-primary-700"
              >
                Save current filters
              </button>
            </div>
          </div>

          {/* Advanced Filters Panel */}
          {showAdvancedFilters && (
            <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Budget Range</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    placeholder="Min"
                    value={budgetMin}
                    onChange={(e) => setBudgetMin(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500"
                  />
                  <span className="text-gray-400">—</span>
                  <input
                    type="number"
                    placeholder="Max"
                    value={budgetMax}
                    onChange={(e) => setBudgetMax(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Deadline</label>
                <select
                  value={deadlineFilter}
                  onChange={(e) => setDeadlineFilter(e.target.value as typeof deadlineFilter)}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">Any deadline</option>
                  <option value="7d">Within 7 days</option>
                  <option value="30d">Within 30 days</option>
                  <option value="90d">Within 90 days</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => { setBudgetMin(''); setBudgetMax(''); setDeadlineFilter(''); }}
                  className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Clear all
                </button>
              </div>
            </div>
          )}
          {showAdvancedFilters && (
            <div className="mt-4 pt-4 border-t border-gray-100">
              <p className="text-xs font-medium text-gray-600 mb-2">Subscribe to new RFQs (keyword / category)</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {rfqSubscriptions.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-800 text-xs rounded-md"
                  >
                    {[s.keyword, s.category].filter(Boolean).join(' · ') || 'Alert'}
                    <button
                      type="button"
                      className="hover:text-red-600"
                      onClick={async () => {
                        const res = await deleteRfqSubscription(s.id)
                        if (res.success) {
                          setRfqSubscriptions((prev) => prev.filter((x) => x.id !== s.id))
                          toast('Subscription removed', 'success')
                        } else toast(res.message || 'Failed', 'error')
                      }}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 items-end">
                <input
                  type="text"
                  value={subKeyword}
                  onChange={(e) => setSubKeyword(e.target.value)}
                  placeholder="Keyword (e.g. Kubernetes)"
                  className="flex-1 min-w-[140px] px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                />
                <select
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                >
                  <option value="">Any category</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    const kw = subKeyword.trim() || null
                    const cat = subCategory || null
                    if (!kw && !cat) {
                      toast('Enter a keyword or pick a category', 'error')
                      return
                    }
                    const res = await createRfqSubscription({ keyword: kw, category: cat })
                    if (res.success && res.data) {
                      setRfqSubscriptions((prev) => [...prev, res.data!])
                      setSubKeyword('')
                      setSubCategory('')
                      toast('Subscription saved', 'success')
                    } else toast(res.message || 'Failed to subscribe', 'error')
                  }}
                  className="px-3 py-1.5 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700"
                >
                  Add alert
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Alert toast */}
        {alertToast && (
          <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white px-4 py-3 rounded-lg shadow-lg text-sm flex items-center gap-2 animate-in fade-in slide-in-from-bottom-4">
            <Bell className="w-4 h-4 text-blue-400" />
            {alertToast}
          </div>
        )}

        {/* RFQ List */}
        {isLoading ? (
          <div className="space-y-4">
            <RfqCardSkeleton />
            <RfqCardSkeleton />
            <RfqCardSkeleton />
            <RfqCardSkeleton />
          </div>
        ) : filteredRFQs.length === 0 ? (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-12 text-center">
            <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No RFQs Found</h3>
            <p className="text-gray-500 mb-4">
              {filter === 'mine'
                ? "You haven't posted any RFQs yet"
                : 'No RFQs match your criteria'}
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="text-primary-600 hover:text-primary-700 font-medium"
            >
              Post your first RFQ
            </button>
          </div>
        ) : (
          <div className="grid gap-4">
            {filteredRFQs.map((rfq) => (
              <div
                key={rfq.id}
                className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 hover:border-primary-200 transition-colors cursor-pointer"
                onClick={() => router.push(`/rfq/${rfq.id}`)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <RfqStatusBadge status={rfq.status} />
                      {rfq.category && (
                        <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-xs">
                          {rfq.category}
                        </span>
                      )}
                      {rfq.isOwner && (
                        <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-xs">
                          Your RFQ
                        </span>
                      )}
                      {rfq.hasSubmitted && !rfq.isOwner && (
                        <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs">
                          Proposal Sent
                        </span>
                      )}
                      {!rfq.isOwner && rfq.status === "OPEN" && (() => {
                        const score = computeMatchScore(rfq);
                        return score >= 60 ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                              score >= 80 ? "bg-green-100 text-green-700" :
                              score >= 60 ? "bg-amber-100 text-amber-700" :
                              "bg-gray-100 text-gray-600"
                            }`}
                            title="Fit score (heuristic): industry, skills overlap with your profile tech stack, and deadline — not semantic AI."
                          >
                            Fit score (heuristic) {score}%
                          </span>
                        ) : null;
                      })()}
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{rfq.title}</h3>
                    <p className="text-gray-600 text-sm line-clamp-2 mb-4">{rfq.description}</p>
                    {rfq.skillsTags && (
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {rfq.skillsTags.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8).map((tag) => (
                          <span key={tag} className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs">{tag}</span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 text-sm text-gray-500">
                      <div className="flex items-center gap-1">
                        <DollarSign className="h-4 w-4" />
                        <span>{formatCurrency(rfq.budget, rfq.budgetCurrency)}</span>
                      </div>
                      {rfq.deadline && (
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          <span>Due: {new Date(rfq.deadline).toLocaleDateString()}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-1">
                        <Users className="h-4 w-4" />
                        <span>{rfq.proposalCount} proposals</span>
                      </div>
                    </div>
                  </div>

                  <ChevronRight className="h-5 w-5 text-gray-400 flex-shrink-0 ml-4" />
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create RFQ Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b flex items-center justify-between">
              <h2 className="text-xl font-semibold text-gray-900">Post New RFQ</h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  placeholder="e.g., Custom CRM Development Project"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Description <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={4}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  placeholder="Describe your project requirements..."
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Skills &amp; technologies
                </label>
                <p className="text-xs text-gray-500 mb-2">Add tags suppliers can match against (press Enter).</p>
                <div className="flex flex-wrap gap-2 mb-2">
                  {skillTags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-primary/10 text-primary text-xs rounded-md"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => setSkillTags((prev) => prev.filter((t) => t !== tag))}
                        className="hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <input
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      const t = skillInput.trim()
                      if (t && !skillTags.includes(t)) {
                        setSkillTags((prev) => [...prev, t])
                        setSkillInput('')
                      }
                    }
                  }}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  placeholder="e.g. React, ISO 9001, SAP…"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">Select category</option>
                    {CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Industry</label>
                  <select
                    value={formData.industry}
                    onChange={(e) => setFormData({ ...formData, industry: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">Select industry</option>
                    {INDUSTRIES.map((ind, idx) => (
                      <option key={ind} value={(idx + 1).toString()}>{ind}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Budget</label>
                  <div className="flex gap-2">
                    <select
                      value={formData.budgetCurrency}
                      onChange={(e) => setFormData({ ...formData, budgetCurrency: e.target.value })}
                      className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                    </select>
                    <input
                      type="number"
                      value={formData.budget}
                      onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                      className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                      placeholder="Amount"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={formData.deadline}
                    onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Detailed Requirements
                </label>
                <textarea
                  value={formData.requirements}
                  onChange={(e) => setFormData({ ...formData, requirements: e.target.value })}
                  rows={4}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
                  placeholder="List specific requirements, technologies, deliverables..."
                />
              </div>

              {/* File Attachments */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Attachments
                </label>
                <label className="flex items-center justify-center w-full h-24 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-gray-50 hover:bg-gray-100 transition-colors">
                  <div className="flex flex-col items-center gap-1">
                    <Paperclip className="w-5 h-5 text-gray-400" />
                    <span className="text-sm text-gray-500">
                      {uploadingRfqFiles ? 'Uploading...' : 'Click to attach files (specs, NDAs, docs)'}
                    </span>
                    {rfqMediaIds.length > 0 && (
                      <span className="text-xs text-primary font-medium">{rfqMediaIds.length} file(s) attached</span>
                    )}
                  </div>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                    disabled={uploadingRfqFiles}
                    onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length === 0) return;
                      setUploadingRfqFiles(true);
                      try {
                        const result = await uploadPostMedia(files);
                        if (result.success && result.data?.mediaIds) {
                          setRfqMediaIds((prev) => [...prev, ...result.data!.mediaIds]);
                        }
                      } catch { /* ignore */ }
                      setUploadingRfqFiles(false);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {rfqMediaIds.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {rfqMediaIds.map((id, idx) => (
                      <span key={id} className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 text-xs rounded-md">
                        File {idx + 1}
                        <button onClick={() => setRfqMediaIds((prev) => prev.filter((_, i) => i !== idx))} className="hover:text-red-500">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* NDA Toggle */}
              <label className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors">
                <input
                  type="checkbox"
                  checked={formData.ndaRequired}
                  onChange={(e) => setFormData({ ...formData, ndaRequired: e.target.checked })}
                  className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                />
                <div>
                  <span className="text-sm font-medium text-gray-700">Require NDA</span>
                  <p className="text-xs text-gray-500">Bidders must sign an NDA before viewing details</p>
                </div>
              </label>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Visibility</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      value="PUBLIC"
                      checked={formData.visibility === 'PUBLIC'}
                      onChange={(e) => setFormData({ ...formData, visibility: e.target.value })}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    <span className="text-sm text-gray-700">Public - visible to all</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      value="INVITE_ONLY"
                      checked={formData.visibility === 'INVITE_ONLY'}
                      onChange={(e) => setFormData({ ...formData, visibility: e.target.value })}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    <span className="text-sm text-gray-700">Invite only</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="p-6 border-t bg-gray-50 flex justify-end gap-3">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={isCreating || !formData.title || !formData.description}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isCreating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Post RFQ
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}


