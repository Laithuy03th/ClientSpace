import type { ObjectId as Id } from 'mongodb';
import type { SchemaV2 } from './schema.v2';

export interface Base { _id: Id; createdAt: Date; updatedAt: Date }
export interface Tenant extends Base { workspaceId: Id }

// ── Identity ────────────────────────────────────────────────────────────────
export type PlatformRole = 'admin' | 'finance' | 'support';
export interface User extends Base {
  email: string; emailVerifiedAt: Date | null; name: string; avatarAssetId?: Id | null; locale: 'vi' | 'en'; timezone: string;
  theme: 'light' | 'dark' | 'system'; status: 'active' | 'deletion_requested' | 'anonymized'; deletionAt?: Date | null;
  passwordHash?: string | null; mfa?: { secretEnc: string; enabledAt: Date | null; lastStep?: number } | null;
  platformRoles?: PlatformRole[]; isDemo?: boolean; trialUsedAt?: Date | null; referralCode?: string; referredBy?: Id | null;
  prefs?: { email: Record<string, boolean>; app: Record<string, boolean>; digest: 'off' | 'daily' | 'weekly'; quietFrom?: number | null; quietTo?: number | null };
  push?: { endpoint: string; p256dh: string; auth: string; at: Date }[];
  consents?: { doc: string; version: string; at: Date }[]; lastWorkspaceId?: Id | null; calToken?: string | null; utm?: Record<string, string>;
}
export interface AuthAccount extends Base { userId: Id; provider: string; subject: string; email: string; emailVerified: boolean }
export interface Session { _id: string; pid: string; userId: Id; createdAt: Date; lastSeenAt: Date; expiresAt: Date; authAt: Date; mfaPending: boolean; ua: string; demo?: boolean }
export interface AuthToken { _id: string; type: 'verify_email' | 'reset' | 'magic' | 'change_email' | 'guest_otp'; userId?: Id; email: string; expiresAt: Date; usedAt: Date | null; createdAt: Date; attempts?: number; data?: Record<string, unknown> }
export interface RecoveryCode extends Base { userId: Id; hash: string; usedAt: Date | null }

// ── Tenancy ─────────────────────────────────────────────────────────────────
export type Role = 'owner' | 'admin' | 'manager' | 'member';
export interface Workspace extends Base {
  slug: string; name: string; industry: string; timezone: string; currency: string; ownerId: Id;
  status: 'active' | 'suspended' | 'archived' | 'closing' | 'closed'; statusReason?: string; closeAt?: Date | null;
  branding: { portalName: string; logoAssetId?: Id | null; accent: string; hideBranding: boolean; welcome: string };
  policies: {
    revisionCap: number; workStart: string; workEnd: string; workDays: number[]; holidays: string[]; linkTtlDays: number; retentionDays: number;
    membersSeeAll: boolean; clientCanInvite: boolean; clientCanReorder: boolean; gateDefault: boolean; requireOnboarding: boolean;
    maxActiveRequests: number; allowTimeOverlap: boolean; silentApproval: boolean;
  };
  onboarding: { step: string; done: Record<string, boolean>; dismissed?: boolean };
  bank?: { name: string; account: string; holder: string; note: string } | null; seq: Record<string, number>;
  cohort?: { name: string; question: string; from: string; to: string; by: string; at: Date };
  showcase?: { enabled: boolean; headline: string; about: string; services: string[]; items: Id[] };
  isDemo?: boolean; demoExpiresAt?: Date | null; ownerTransfer?: { toUserId: Id; at: Date } | null; uploadsBlocked?: boolean;
}
export interface Membership extends Tenant { userId: Id; role: Role; status: 'active' | 'suspended' | 'left'; grants: string[]; customRoleId?: Id | null; title?: string; weeklyHours?: number; permVersion: number }
export interface CustomRole extends Tenant { name: string; base: Role; grants: string[] }
export interface Group extends Tenant { name: string; leadUserId?: Id | null; memberIds: Id[]; visibility: 'all' | 'members'; }
export interface Invitation extends Tenant {
  tokenHash: string; kind: 'member' | 'client'; email: string; role?: Role; contactId?: Id; projectIds: Id[]; roles?: AccessRole[]; billing?: boolean;
  expiresAt: Date; status: 'pending' | 'accepted' | 'revoked'; invitedBy: Id; acceptedBy?: Id; sentCount: number;
}
export interface GuestLink extends Tenant { tokenHash: string; projectId: Id; deliverableId: Id; label: string; email?: string | null; requireEmail: boolean; roles: AccessRole[]; expiresAt: Date; revokedAt: Date | null; createdBy: Id; uses: number }
export interface GuestSession { _id: string; linkId: Id; workspaceId: Id; name: string; email?: string; expiresAt: Date; createdAt: Date }

// ── Clients ─────────────────────────────────────────────────────────────────
export type AccessRole = 'view' | 'comment' | 'approve';
export interface ClientOrg extends Tenant { aiMemory?: boolean; name: string; legalName?: string; taxCode?: string; address?: string; website?: string; billingEmail?: string; status: 'active' | 'archived'; ownerId?: Id | null; creditBalance?: number; maxActiveRequests?: number | null }
export interface ClientContact extends Tenant { orgId: Id; name: string; email: string; phone?: string; title?: string; userId?: Id | null; status: 'none' | 'invited' | 'active' | 'revoked'; billing: boolean; canInvite: boolean }
export interface ClientAccess extends Tenant { projectId: Id; contactId: Id; orgId: Id; userId?: Id | null; roles: AccessRole[] }
export interface ClientNote extends Tenant { orgId: Id; body: string; authorId: Id; authorName: string }
export interface BrandKit extends Tenant { orgId: Id; version: number; colors: { name: string; hex: string }[]; fonts: string[]; guideline: string; assetIds: Id[]; createdBy: Id; current: boolean }
export interface Lead extends Tenant { name: string; company: string; email: string; phone?: string; stage: string; ownerId?: Id | null; source: string; nextAction?: string; nextAt?: Date | null; brief: string; valueMinor?: number; consentAt?: Date | null; convertedOrgId?: Id | null; revision: number }
export interface MarketingLead extends Base { name: string; email: string; company?: string; message: string; consentAt: Date; consentVersion: string; status: 'new' | 'contacted' | 'qualified' | 'closed' | 'spam'; utm?: Record<string, string>; note?: string }

// ── Requests ────────────────────────────────────────────────────────────────
export type RequestStatus = 'draft' | 'submitted' | 'needs_info' | 'accepted' | 'rejected' | 'in_progress' | 'delivered' | 'closed';
export interface FormField { key: string; label: string; type: 'text' | 'textarea' | 'select' | 'date' | 'number' | 'file'; required: boolean; options?: string[]; help?: string; showIf?: { key: string; equals: string } }
export interface ServiceRequest extends Tenant {
  creditsSpent?: number;
  number: number; orgId: Id; contactId?: Id | null; createdBy: Id; serviceId?: Id | null; formVersionId?: Id | null; status: RequestStatus; title: string;
  answers: Record<string, string>; snapshot?: { title: string; answers: Record<string, string>; fields: FormField[]; attachments: Id[]; at: Date; serviceName?: string } | null;
  attachments: Id[]; priority: 'low' | 'normal' | 'high' | 'urgent'; order: number; assigneeId?: Id | null; dueAt?: Date | null; decisionReason?: string;
  projectId?: Id | null; revision: number; opKey?: string; checklist: { label: string; required: boolean; done: boolean }[]; override?: { by: Id; reason: string; at: Date } | null; submittedAt?: Date | null; source: 'portal' | 'studio' | 'api' | 'lead';
}
export interface Service extends Tenant { name: string; description: string; outputs: string[]; slaDays?: number | null; priceMinor?: number | null; currency: string; showPrice: boolean; conditions: string; formTemplateId?: Id | null; active: boolean; creditCost?: number }
export interface FormTemplate extends Tenant { name: string; currentVersionId: Id; version: number; archived: boolean }
export interface FormVersion extends Tenant { templateId: Id; version: number; fields: FormField[]; createdBy: Id }

// ── Work ────────────────────────────────────────────────────────────────────
export type ProjectStatus = 'planned' | 'active' | 'waiting_client' | 'on_hold' | 'completed' | 'archived';
export interface Project extends Tenant {
  number: number; name: string; description: string; orgId: Id | null; status: ProjectStatus; startAt?: Date | null; dueAt?: Date | null; completedAt?: Date | null; dueSnapshot?: Date | null;
  visibility: 'workspace' | 'assigned'; managerId?: Id | null; revisionCap: number; gate: boolean; currency: string; budgetMinutes?: number | null; budgetMinor?: number | null; budgetThresholds: number[];
  template?: { id: Id; version: number } | null; requestId?: Id | null; quoteId?: Id | null; custom: Record<string, string>; clientSummary: string; createdBy: Id; revision: number; prevStatus?: ProjectStatus;
  checklist: { key: string; label: string; done: boolean; required: boolean; client: boolean }[]; folders: string[]; extraRevisions: number; baselineRevision?: number; releaseOnly?: boolean;
}
export interface ProjectMember extends Tenant { projectId: Id; userId: Id; role: 'manager' | 'contributor' | 'viewer' }
export interface Milestone extends Tenant { projectId: Id; title: string; ownerId?: Id | null; dueAt?: Date | null; status: 'open' | 'done'; requiresApproval: boolean; clientVisible: boolean; order: number; completedAt?: Date | null; changeRequestId?: Id | null }
export type TaskStatus = 'todo' | 'doing' | 'review' | 'done';
export interface Task extends Tenant {
  projectId: Id; title: string; description: string; status: TaskStatus; assigneeId?: Id | null; priority: 'low' | 'normal' | 'high' | 'urgent'; startAt?: Date | null; dueAt?: Date | null; labels: string[];
  checklist: { id: string; label: string; done: boolean }[]; attachments: Id[]; order: number; milestoneId?: Id | null; estimateMinutes?: number | null; blockedBy: Id[]; custom: Record<string, string>;
  source?: { threadId: Id; deliverableId: Id; versionId: Id; visibility: 'internal' | 'client' } | null; createdBy: Id; revision: number; completedAt?: Date | null; opKey?: string;
}
export interface ProjectTemplate extends Tenant { name: string; industry: string; version: number; rootId: Id; current: boolean; description: string; builtin?: boolean; body: { revisionCap: number; clientSummary: string; milestones: { title: string; offsetDays: number; requiresApproval: boolean; clientVisible: boolean }[]; tasks: { title: string; milestone?: number; offsetDays?: number; estimateMinutes?: number; checklist: string[] }[]; deliverables: { title: string; kind: 'image' | 'video' }[]; checklist: string[] } }
export interface CustomField extends Tenant { entity: 'project' | 'task'; key: string; label: string; type: 'text' | 'select' | 'number' | 'date'; options: string[] }
export interface SavedView extends Tenant { userId: Id; scope: string; name: string; query: Record<string, string>; shared: boolean }

// ── Media ───────────────────────────────────────────────────────────────────
export type MediaKind = 'image' | 'video' | 'raw';
export type Purpose = 'deliverable' | 'voice' | 'attachment' | 'brand' | 'logo' | 'avatar' | 'receipt' | 'library' | 'subtitle';
export interface MediaAsset extends Tenant {
  provider: 'cloudinary' | 'local' | 'bundled'; cloud: string; publicId: string; providerAssetId: string; providerVersion?: string; resourceType: MediaKind; deliveryType: 'authenticated' | 'upload'; format: string; mime: string;
  bytes: number; width?: number; height?: number; durationMs?: number; checksum?: string; ownerId: Id; ownerKind: 'member' | 'client'; projectId?: Id | null; orgId?: Id | null; deliverableId?: Id | null; kind: MediaKind; purpose: Purpose;
  name: string; folder: string; tags: string[]; status: 'processing' | 'ready' | 'failed' | 'deletion_pending' | 'deleted'; isPublic: boolean; clientVisible: boolean; error?: string; deletedAt?: Date | null; deletedBy?: Id | null;
}
export interface UploadIntent extends Tenant {
  userId: Id; actorKind: 'member' | 'client'; projectId?: Id | null; orgId?: Id | null; deliverableId?: Id | null; purpose: Purpose; kind: MediaKind; provider: 'cloudinary' | 'local'; publicId: string; folder: string; maxBytes: number;
  declared: { name: string; bytes: number; mime: string }; status: 'issued' | 'uploading' | 'validating' | 'finalized' | 'failed' | 'expired'; expiresAt: Date; assetId?: Id | null; error?: string; policyVersion: number; clientVisible: boolean; attempts: number;
}
export interface QuotaReservation extends Tenant { intentId: Id; bytes: number; status: 'held' | 'settled' | 'released'; expiresAt: Date }
export interface UsageCounter { _id: string; workspaceId: Id | null; key: string; used: number; reserved: number; updatedAt: Date }

// ── Proofing ────────────────────────────────────────────────────────────────
export interface Deliverable extends Tenant {
  projectId: Id; title: string; kind: MediaKind; milestoneId?: Id | null; ownerId?: Id | null; versionSeq: number; currentVersionId?: Id | null; currentVersionNumber: number; publishedVersionId?: Id | null; publishedVersionNumber: number;
  status: 'draft' | 'in_review' | 'changes_requested' | 'approved'; dueAt?: Date | null; revisionCap: number; revisionsUsed: number; gate: boolean; handoverAt?: Date | null; threadSeq: number; revision: number; deletedAt?: Date | null; approvedVersionId?: Id | null; activeCycleId?: Id | null; order: number; showcase?: { by: string; userId: Id; showName: boolean; at: Date } | null;
}
export interface AssetVersion extends Tenant { deliverableId: Id; projectId: Id; number: number; assetId: Id; changelog: string; resolvedThreadIds: Id[]; restoredFrom?: number | null; publishedAt?: Date | null; publishedBy?: Id | null; status: 'ready' | 'deleted'; createdBy: Id; createdByName: string; snapshot: { bytes: number; width?: number; height?: number; durationMs?: number; checksum?: string; format: string; providerAssetId: string }; subtitles?: { lang: string; cues: { startMs: number; endMs: number; text: string }[] } | null }
export interface ReviewCycle extends Tenant {
  deliverableId: Id; projectId: Id; versionId: Id; versionNumber: number; status: 'requested' | 'changes_requested' | 'approved' | 'canceled' | 'expired'; policy: { type: 'any' | 'all' | 'named'; version: number; namedContactId?: Id | null };
  reviewers: { contactId: Id; userId?: Id | null; name: string; email: string }[]; dueAt?: Date | null; message: string; terms: { version: string; text: string }; requestedBy: Id; requestedByName: string; decidedAt?: Date | null; canceledReason?: string; roundCounted: boolean; remindedAt?: Date | null; overdueNotifiedAt?: Date | null; nudgedAt?: Date; decisionCount: number; active: boolean;
}
export interface ReviewDecision extends Tenant { cycleId: Id; deliverableId: Id; projectId: Id; versionId: Id; contactId: Id; userId: Id; decision: 'approve' | 'request_changes'; note: string; opKey: string; snapshot: Record<string, unknown> }
export interface Anchor { type: 'general' | 'point' | 'rect' | 'path' | 'time' | 'range' | 'frame' | 'page'; x?: number; y?: number; w?: number; h?: number; points?: number[]; tMs?: number; endMs?: number; page?: number; shape?: 'point' | 'rect' | 'path' }
export interface Thread extends Tenant {
  scope: 'version' | 'project'; projectId: Id; deliverableId?: Id | null; versionId?: Id | null; versionNumber?: number | null; number: number; visibility: 'internal' | 'client'; anchor: Anchor; status: 'open' | 'resolved'; important: boolean;
  intent?: import('./schema.v2').Intent; issueId?: Id | null; title?: string; author: Author; taskId?: Id | null; commentCount: number; lastAt: Date; watchers: Id[]; resolvedBy?: string; resolvedAt?: Date | null; opKey?: string; deletedAt?: Date | null;
}
export interface Author { kind: 'member' | 'client' | 'guest' | 'system'; userId?: Id | null; contactId?: Id | null; guestId?: string | null; name: string }
export interface Comment extends Tenant { threadId: Id; projectId: Id; deliverableId?: Id | null; versionId?: Id | null; visibility: 'internal' | 'client'; body: string; author: Author; editedAt?: Date | null; deletedAt?: Date | null; history: { body: string; at: Date }[]; reactions: { emoji: string; by: string }[]; mentions: Id[]; opKey?: string; voice?: { assetId: Id; ms: number } | null }
export interface Presence { _id: string; workspaceId: Id; deliverableId: Id; actor: string; kind: 'member' | 'client' | 'guest'; name: string; orgIds: string[]; version: number; at: Date; expiresAt: Date }
export interface ChangeRequest extends Tenant { number: number; projectId: Id; orgId: Id | null; deliverableId?: Id | null; title: string; description: string; amountMinor: number; currency: string; deadlineDays: number; extraRevisions: number; status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'canceled'; decision?: { by: Author; at: Date; note: string; snapshot: Record<string, unknown> } | null; invoiceId?: Id | null; milestoneId?: Id | null; createdBy: Id; revision: number; startPolicy: 'on_accept' | 'on_payment'; unlockedAt?: Date | null }

// ── Studio finance ──────────────────────────────────────────────────────────
export interface Line { description: string; qtyMilli: number; unitMinor: number; totalMinor: number; timeEntryIds?: Id[] }
export interface Totals { subtotalMinor: number; discountMinor: number; taxMinor: number; totalMinor: number }
export interface Pricing { lines: Line[]; discount: { type: 'none' | 'percent' | 'fixed'; value: number }; taxBp: number; currency: string; totals: Totals }
export interface Quote extends Tenant, Pricing {
  number: number; version: number; rootId: Id; orgId: Id; title: string; status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'superseded'; scope: string; timeline: string; terms: string; revisionCap: number; schedule: { label: string; percentBp: number; dueDays: number; amountMinor: number }[]; validUntil?: Date | null;
  sentAt?: Date | null; decision?: { by: Author; at: Date; note: string; snapshot: Record<string, unknown> } | null; projectId?: Id | null; invoicedAt?: Date | null; createdBy: Id; revision: number; templateRef?: { id: Id; version: number } | null;
}
export interface QuoteTemplate extends Tenant { name: string; version: number; rootId: Id; current: boolean; body: Pick<Quote, 'lines' | 'discount' | 'taxBp' | 'scope' | 'timeline' | 'terms' | 'revisionCap' | 'schedule'> & { currency: string } }
export interface StudioInvoice extends Tenant, Pricing {
  number: string; orgId: Id; projectId?: Id | null; title: string; status: 'draft' | 'issued' | 'void'; dueAt?: Date | null; issuedAt?: Date | null; voidReason?: string; snapshot?: { studio: Record<string, string>; client: Record<string, string> } | null; notes: string; reference: string;
  paidMinor: number; creditedMinor: number; quoteId?: Id | null; scheduleIndex?: number | null; changeRequestId?: Id | null; sourceKey?: string; createdBy: Id; revision: number; kind: 'standard' | 'deposit' | 'milestone' | 'change' | 'retainer' | 'time'; remindedAt?: Date | null;
}
export interface StudioPayment extends Tenant { orgId: Id; amountMinor: number; currency: string; reference: string; method: 'bank_transfer' | 'cash' | 'other'; status: 'pending_verification' | 'confirmed' | 'rejected'; invoiceId?: Id | null; submittedBy: Author; evidenceAssetId?: Id | null; evidenceNote: string; receivedAt?: Date | null; verifiedBy?: Id | null; verifiedByName?: string; verifiedAt?: Date | null; reason?: string; bankRef?: string | null; allocatedMinor: number; refundedMinor: number; opKey: string }
export interface StudioAllocation extends Tenant { paymentId: Id; invoiceId: Id; amountMinor: number; currency: string; kind: 'payment' | 'reversal'; by: Id; note?: string }
export interface StudioAdjustment extends Tenant { type: 'credit' | 'refund'; invoiceId?: Id | null; paymentId?: Id | null; amountMinor: number; currency: string; status: 'requested' | 'confirmed' | 'rejected'; reason: string; requestedBy: Id; confirmedBy?: Id | null; confirmedAt?: Date | null; bankRef?: string; opKey: string }
export interface Retainer extends Tenant { orgId: Id; projectId?: Id | null; name: string; unit: 'minute' | 'credit'; quota: number; balance: number; rolloverCap: number; allowNegative: boolean; periodStart: Date; periodEnd: Date; status: 'active' | 'ended'; revision: number; priceMinor?: number; currency: string }
export interface RetainerEntry extends Tenant { retainerId: Id; type: 'grant' | 'use' | 'refund' | 'expire' | 'rollover' | 'adjust'; amount: number; balanceAfter: number; ref?: string; note: string; by: Id | null; opKey: string }
export interface RecurringInvoice extends Tenant { orgId: Id; projectId?: Id | null; title: string; pricing: Pricing; everyMonths: number; nextAt: Date; dueDays: number; active: boolean; runs: number }

// ── SaaS billing ────────────────────────────────────────────────────────────
export type Feature = 'image_review' | 'video_review' | 'approval_evidence' | 'multi_approver' | 'change_requests' | 'branding' | 'white_label' | 'quotes' | 'invoices' | 'templates' | 'time_tracking' | 'retainers' | 'reports' | 'automation' | 'api' | 'webhooks' | 'custom_roles' | 'compare' | 'guest_links' | 'ai';
export interface Limits { seats: number; projects: number; storageBytes: number; activeRequests: number; clients: number }
export interface PlanVersion extends Base { code: string; version: number; name: string; tagline: string; features: Feature[]; limits: Limits; prices: { months: number; currency: string; amountMinor: number }[]; trialDays: number; priceLabel: string; status: 'active' | 'retired'; order: number; audience: string }
export interface SaasSubscription extends Tenant { planCode: string; planVersion: number; status: 'free' | 'trialing' | 'active' | 'grace' | 'canceled' | 'expired'; periodStart: Date; periodEnd: Date | null; graceUntil: Date | null; cancelAtPeriodEnd: boolean; scheduled?: { planCode: string; planVersion: number; at: Date } | null; revision: number; lastOrderId?: Id | null; remindedFor?: string }
export interface SaasOrder extends Tenant { code: string; kind: 'new' | 'renew' | 'upgrade'; plan: { code: string; version: number; name: string; features: Feature[]; limits: Limits }; months: number; currency: string; listMinor: number; discountMinor: number; amountMinor: number; couponCode?: string | null; status: 'created' | 'pending_verification' | 'confirmed' | 'rejected' | 'canceled' | 'expired' | 'refunded'; buyerId: Id; buyerNote?: string; reason?: string; expiresAt: Date; confirmedAt?: Date | null; workspaceName: string; revision: number }
export interface SaasPayment extends Base { workspaceId: Id | null; orderId: Id | null; amountMinor: number; currency: string; bankRef: string; receivedAt: Date; status: 'unmatched' | 'confirmed' | 'reversed'; confirmedBy?: Id; confirmedByName?: string; source: string; reason: string; opKey: string; refundedMinor: number }
export interface SaasLedger extends Tenant { type: 'payment' | 'refund' | 'adjustment'; orderId?: Id; paymentId?: Id; amountMinor: number; currency: string; key: string; note: string; by: Id; effect?: Record<string, unknown> }
export interface EntitlementOverride extends Tenant { features: Feature[]; limits: Partial<Limits>; reason: string; expiresAt: Date; by: Id; revokedAt: Date | null }
export interface Coupon extends Base { code: string; percentBp?: number; amountMinor?: number; currency?: string; planCodes: string[]; maxRedemptions: number; redeemed: number; expiresAt: Date; active: boolean; note: string; perWorkspace: number }
export interface CouponRedemption extends Tenant { couponId: Id; orderId: Id; status: 'held' | 'used' | 'released' }

// ── Time ────────────────────────────────────────────────────────────────────
export interface RunningTimer { _id: string; workspaceId: Id; userId: Id; projectId: Id; taskId?: Id | null; note: string; startedAt: Date; billable: boolean }
export interface TimeEntry extends Tenant { userId: Id; projectId: Id; taskId?: Id | null; startedAt: Date; endedAt: Date; minutes: number; note: string; billable: boolean; billRateMinor: number | null; costRateMinor: number | null; currency: string; status: 'open' | 'submitted' | 'approved' | 'rejected'; invoiceId?: Id | null; week: string; history: { at: Date; by: Id; reason: string; from: Record<string, unknown> }[]; retainerId?: Id | null; opKey?: string; deletedAt?: Date | null }
export interface Timesheet extends Tenant { userId: Id; week: string; status: 'submitted' | 'approved' | 'rejected'; minutes: number; decidedBy?: Id; note?: string }
export interface RateCard extends Tenant { userId: Id; billRateMinor: number | null; costRateMinor: number | null; currency: string; from: Date; by: Id }

// ── Collaboration / ops ─────────────────────────────────────────────────────
export interface Notification extends Tenant { userId: Id; type: string; title: string; body: string; href: string; readAt: Date | null; projectId?: Id | null; audience: 'internal' | 'client'; dedupeKey: string; emailState?: string }
export interface EmailDelivery extends Base { workspaceId?: Id | null; to: string; template: string; locale: string; data: Record<string, string>; status: 'queued' | 'sent' | 'failed' | 'skipped' | 'suppressed'; attempts: number; dedupeKey: string; providerId?: string; error?: string; sentAt?: Date; recheck?: { userId: Id; projectId?: Id | null; workspaceId: Id } | null }
export interface ActivityEvent extends Tenant { projectId?: Id | null; orgId?: Id | null; type: string; audience: 'internal' | 'client'; actor: Author; text: string; finance?: boolean; ref?: { type: string; id: string } }
export interface AuditEvent extends Base { scope: 'workspace' | 'platform' | 'user'; workspaceId: Id | null; actorId: Id | null; actorName: string; action: string; target: string; data: Record<string, unknown>; requestId?: string }
export interface SecurityEvent extends Base { type: string; key: string; userId?: Id | null; workspaceId?: Id | null; data: Record<string, unknown> }
export interface Job extends Base { type: string; payload: Record<string, unknown>; workspaceId: Id | null; status: 'pending' | 'running' | 'succeeded' | 'retry_wait' | 'dead_letter'; runAt: Date; attempt: number; maxAttempts: number; lockedUntil: Date | null; leaseOwner: string | null; dedupeKey: string; lastErrorCode?: string; finishedAt?: Date }
export interface WebhookEndpoint extends Tenant { url: string; events: string[]; secretEnc: string; active: boolean; failures: number; createdBy: Id }
export interface WebhookDelivery extends Tenant { endpointId: Id; event: string; eventId: string; payload: Record<string, unknown>; status: 'pending' | 'delivered' | 'failed'; attempts: number; responseStatus?: number; error?: string; deliveredAt?: Date }
export interface WebhookEvent extends Base { provider: string; eventId: string; type: string; status: 'received' | 'processed' | 'ignored' | 'failed'; payload: Record<string, unknown>; error?: string }
export interface IdempotencyRecord { _id: string; bodyHash: string; result: unknown; createdAt: Date; expiresAt: Date }
export interface RateBucket { _id: string; count: number; expiresAt: Date }
export interface ApiKey extends Tenant { name: string; prefix: string; hash: string; scopes: string[]; expiresAt: Date | null; revokedAt: Date | null; lastUsedAt?: Date; createdBy: Id; origins: string[] }
export interface AutomationRule extends Tenant { name: string; event: string; conditions: { field: string; op: string; value: string }[]; action: { type: string; params: Record<string, string> }; active: boolean; runs: number; lastRunAt?: Date; createdBy: Id }
export interface ScheduledReport extends Tenant { report: string; every: 'week' | 'month'; nextAt: Date; userId: Id; active: boolean; lastRunAt?: Date; lastStatus?: string }
export interface FeatureFlag { _id: string; enabled: boolean; workspaceIds: Id[]; description: string; updatedAt: Date; updatedBy?: string; previous?: boolean }
export interface Announcement extends Base { kind: 'ops' | 'marketing'; title: string; body: string; from: Date; to: Date; active: boolean; by: Id }
export interface SystemState { _id: string; maintenance?: boolean; message?: string; updatedAt: Date; [k: string]: unknown }
export interface AbuseReport extends Base { workspaceId: Id | null; reporterId?: Id | null; email?: string; target: string; reason: string; status: 'new' | 'reviewing' | 'actioned' | 'dismissed' | 'appealed'; resolution?: string; appeal?: string }
export interface SupportTicket extends Base { workspaceId: Id | null; userId: Id; subject: string; status: 'open' | 'waiting' | 'closed'; messages: { by: string; staff: boolean; body: string; at: Date }[] }
export interface SupportGrant extends Tenant { ticketId?: Id | null; staffId?: Id | null; scope: 'metadata' | 'projects_read'; grantedBy: Id; expiresAt: Date; revokedAt: Date | null; used: number; reason: string }
export interface Survey extends Tenant { projectId: Id; contactId: Id; userId: Id; score: number; comment: string; testimonialConsent: boolean; testimonialText: string; published: boolean; name: string }
export interface Referral extends Base { referrerId: Id; referredId: Id; workspaceId?: Id | null; status: 'signed_up' | 'qualified' | 'rewarded' | 'rejected'; couponId?: Id; reason?: string }
export interface ProductEvent { _id?: Id; type: string; workspaceId: Id | null; userId: Id | null; at: Date; once?: string; props?: Record<string, string | number> }
export interface CreditEntry extends Tenant { orgId: Id; type: 'purchase' | 'use' | 'refund' | 'expire' | 'adjust'; amount: number; balanceAfter: number; note: string; opKey: string; by: Id | null; expiresAt?: Date | null; remaining?: number }
export interface AiUsage extends Tenant { userId: Id; feature: string; inputTokens: number; outputTokens: number; costMicroCents: number; seconds?: number; month: string }
export interface AiDraft extends Tenant { kind: string; projectId?: Id | null; refId?: Id | null; content: Record<string, unknown>; status: 'draft' | 'accepted' | 'discarded'; by: Id; sources: string[] }

export interface Schema extends SchemaV2 {
  users: User; authAccounts: AuthAccount; sessions: Session; authTokens: AuthToken; recoveryCodes: RecoveryCode;
  workspaces: Workspace; memberships: Membership; customRoles: CustomRole; groups: Group; invitations: Invitation; guestLinks: GuestLink; guestSessions: GuestSession;
  clientOrgs: ClientOrg; clientContacts: ClientContact; clientAccess: ClientAccess; clientNotes: ClientNote; brandKits: BrandKit; leads: Lead; marketingLeads: MarketingLead;
  requests: ServiceRequest; services: Service; formTemplates: FormTemplate; formVersions: FormVersion;
  projects: Project; projectMembers: ProjectMember; milestones: Milestone; tasks: Task; projectTemplates: ProjectTemplate; customFields: CustomField; savedViews: SavedView;
  mediaAssets: MediaAsset; uploadIntents: UploadIntent; quotaReservations: QuotaReservation; usageCounters: UsageCounter;
  deliverables: Deliverable; assetVersions: AssetVersion; reviewCycles: ReviewCycle; reviewDecisions: ReviewDecision; threads: Thread; comments: Comment; presence: Presence; changeRequests: ChangeRequest;
  quotes: Quote; quoteTemplates: QuoteTemplate; studioInvoices: StudioInvoice; studioPayments: StudioPayment; studioPaymentAllocations: StudioAllocation; studioAdjustments: StudioAdjustment; retainers: Retainer; studioRetainerLedger: RetainerEntry; recurringInvoices: RecurringInvoice;
  planCatalogVersions: PlanVersion; saasSubscriptions: SaasSubscription; saasOrders: SaasOrder; saasPayments: SaasPayment; saasLedger: SaasLedger; entitlementOverrides: EntitlementOverride; coupons: Coupon; couponRedemptions: CouponRedemption;
  runningTimers: RunningTimer; timeEntries: TimeEntry; timesheets: Timesheet; rateCards: RateCard;
  notifications: Notification; emailDeliveries: EmailDelivery; emailSuppressions: { _id: string; reason: string; createdAt: Date }; activityEvents: ActivityEvent; auditEvents: AuditEvent; securityEvents: SecurityEvent;
  jobs: Job; webhookEndpoints: WebhookEndpoint; webhookDeliveries: WebhookDelivery; webhookEvents: WebhookEvent; idempotencyRecords: IdempotencyRecord; rateLimits: RateBucket; apiKeys: ApiKey; automationRules: AutomationRule; scheduledReports: ScheduledReport;
  featureFlags: FeatureFlag; announcements: Announcement; systemState: SystemState; abuseReports: AbuseReport; supportTickets: SupportTicket; supportGrants: SupportGrant; surveys: Survey; referrals: Referral; productEvents: ProductEvent; serviceCreditLedger: CreditEntry; aiUsage: AiUsage; aiDrafts: AiDraft; migrations: { _id: string; appliedAt: Date; checksum?: string };
}
export type CollectionName = keyof Schema;
/** Collections scoped by workspaceId, used by export, purge, backup and the tenant-isolation tests. */
export const TENANT_COLLECTIONS = [
  'memberships', 'customRoles', 'groups', 'invitations', 'guestLinks', 'guestSessions', 'clientOrgs', 'clientContacts', 'clientAccess', 'clientNotes', 'brandKits', 'leads', 'requests', 'services', 'formTemplates', 'formVersions',
  'projects', 'projectMembers', 'milestones', 'tasks', 'projectTemplates', 'customFields', 'savedViews', 'mediaAssets', 'uploadIntents', 'quotaReservations', 'deliverables', 'assetVersions', 'reviewCycles', 'reviewDecisions', 'threads', 'comments', 'presence', 'changeRequests',
  'quotes', 'quoteTemplates', 'studioInvoices', 'studioPayments', 'studioPaymentAllocations', 'studioAdjustments', 'retainers', 'studioRetainerLedger', 'recurringInvoices', 'saasSubscriptions', 'saasOrders', 'saasLedger', 'entitlementOverrides', 'couponRedemptions',
  'runningTimers', 'timeEntries', 'timesheets', 'rateCards', 'notifications', 'activityEvents', 'webhookEndpoints', 'webhookDeliveries', 'apiKeys', 'automationRules', 'scheduledReports', 'supportGrants', 'surveys', 'serviceCreditLedger', 'aiUsage', 'aiDrafts',
  'requirements', 'requirementRevisions', 'scopeBaselines', 'changeOffers', 'decisionRecords', 'dependencyEdges', 'decisionGrants', 'feedbackIssues', 'feedbackCommits', 'evidenceItems', 'reviewSessions', 'scenarioSnapshots', 'releaseBundles', 'releaseReceipts', 'rightsDeclarations', 'brandRules', 'ruleImpacts', 'campaigns', 'campaignCells', 'campaignComponents', 'commentTranslations', 'domainEvents', 'projections',
] as const satisfies readonly CollectionName[];
