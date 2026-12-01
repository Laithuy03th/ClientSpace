import type { ObjectId } from 'mongodb';
import type { Anchor, Author, Tenant } from './schema';
type Id = ObjectId;

// ── V2 · requirements, scope, decisions ─────────────────────────────────────
/** Where a statement came from, and how far it has been confirmed. Never upgraded by the system on its own. */
export interface Source { kind: 'manual' | 'thread' | 'request' | 'quote' | 'decision' | 'import'; id?: Id | null; excerpt: string; version?: number | null; level: 'imported' | 'author_confirmed' | 'agreed' }
export interface Requirement extends Tenant { projectId: Id; number: number; text: string; criteria: string[]; topic: string; source: Source; ownerId: Id | null; visibility: 'internal' | 'client'; status: 'needs_clarity' | 'active' | 'superseded' | 'withdrawn'; unclear: string[]; revision: number; createdBy: Id; agreedRevision?: number | null }
export interface RequirementRevision extends Tenant { projectId: Id; requirementId: Id; revision: number; text: string; criteria: string[]; visibility: 'internal' | 'client'; by: Author; reason: string }
export interface ScopeItem { key: string; name: string; format: string; quantity: number; durationSec: number | null; languages: string[]; license: string }
export interface ScopeBaseline extends Tenant {
  projectId: Id; revision: number; status: 'draft' | 'sent' | 'active' | 'superseded' | 'declined' | 'canceled'; items: ScopeItem[]; requirements: { id: Id; number: number; text: string; criteria: string[]; revision: number }[];
  revisionCap: number; deadline: Date | null; currency: string; feeMinor: number | null; notes: string; origin: 'manual' | 'legacy' | 'offer'; offerId?: Id | null; unconfirmed: boolean;
  acceptance?: { by: Author; contactId: Id; at: Date; terms: string; capability: string } | null; declined?: { by: Author; at: Date; note: string } | null; sentAt?: Date | null; createdBy: Id; rev: number;
}
export interface DeltaRow { key: string; name: string; field: 'added' | 'removed' | 'name' | 'format' | 'quantity' | 'durationSec' | 'languages' | 'license'; from: string; to: string }
export interface OfferOption {
  key: string; name: string; intent: 'keep_date' | 'keep_budget' | 'expand' | 'other'; outputs: string; items: ScopeItem[]; feeMinor: number; dueAt: Date | null; extraRevisions: number; conditions: string; tradeoff: string; work: string[];
  // internal only, never leaves offerForClient()
  effortLow: number | null; effortHigh: number | null; externalMinor: number; waivedMinor: number; waiveReason: string; goodwillMinutes: number; capacity: { policy: 'must_fit' | 'studio_confirms'; state: 'fits' | 'tight' | 'unknown'; freeMinutes: number | null; at: Date | null; note: string };
}
export interface ChangeOffer extends Tenant {
  projectId: Id; number: number; title: string; ask: string; source: Source; baseBaselineId: Id; baseRevision: number; proposed: ScopeItem[]; delta: DeltaRow[]; classification: { value: 'in_scope' | 'out_of_scope' | 'unclear'; by: Author; at: Date; reason: string } | null;
  assumptions: string; options: OfferOption[]; currency: string; expiresAt: Date | null; status: 'draft' | 'sent' | 'accepted' | 'declined' | 'stale' | 'expired' | 'canceled'; staleReason?: string; sentAt?: Date | null; createdBy: Id; rev: number;
  acceptance?: { optionKey: string; by: Author; contactId: Id; capability: string; at: Date; note: string; snapshot: Record<string, unknown>; baselineId: Id; changeRequestId: Id } | null; declined?: { by: Author; at: Date; note: string } | null; value?: { by: string; at: Date; baselineMinutes: number | null; note: string } | null;
}
export interface DecisionRecord extends Tenant { projectId: Id; number: number; topic: string; question: string; options: { key: string; label: string }[]; selected: string; rationale: string; authority: { kind: 'client' | 'member'; contactId?: Id | null; capability: string }; by: Author; sources: { type: string; id: Id; label: string }[]; scope: string; visibility: 'internal' | 'client'; status: 'binding' | 'superseded'; supersedes?: Id | null; supersededBy?: Id | null; opKey: string }
export type NodeType = 'requirement' | 'baseline' | 'decision' | 'offer' | 'issue' | 'thread' | 'deliverable' | 'version' | 'release' | 'task' | 'rule' | 'cell' | 'component';
export type EdgeRel = 'derived_from' | 'included_in' | 'decides' | 'implements' | 'verified_by' | 'delivered_in' | 'affects' | 'blocks' | 'supersedes' | 'feedback_on' | 'depends_on';
export interface DependencyEdge extends Tenant { projectId: Id; from: { type: NodeType; id: Id; version?: number | null }; rel: EdgeRel; to: { type: NodeType; id: Id; version?: number | null }; visibility: 'internal' | 'client'; by: Author; note: string }
/** Who may bind a topic on the client side. A delegate never holds more than the owner, and only for a while. */
export interface DecisionGrant extends Tenant { projectId: Id; topic: string; contactId: Id; kind: 'owner' | 'delegate'; grantedBy: Author; grantedByContactId?: Id | null; expiresAt: Date | null; revokedAt: Date | null }

// ── V2 · consensus and evidence ─────────────────────────────────────────────
export type Intent = 'comment' | 'question' | 'preference' | 'change' | 'approval_note';
export interface FeedbackIssue extends Tenant {
  projectId: Id; deliverableId: Id; versionId: Id; versionNumber: number; number: number; title: string; topic: string; members: { threadId: Id; versionNumber: number; anchor: Anchor; author: string; excerpt: string }[]; conflict: 'none' | 'suspected' | 'confirmed' | 'dismissed'; conflictNote: string;
  status: 'open' | 'packet' | 'decided' | 'committed' | 'dropped'; question: string; options: { key: string; label: string; consequence: string }[]; recommendation: string; dueAt: Date | null; packetAt?: Date | null; ballots: { contactId: Id; by: Author; key: string; note: string; at: Date }[]; decisionId?: Id | null; remindedAt?: Date | null; createdBy: Id; rev: number;
}
export interface FeedbackCommit extends Tenant { projectId: Id; deliverableId: Id; versionNumber: number; number: number; issueIds: Id[]; threadIds: Id[]; summary: string; by: Author; amends?: Id | null; opKey: string }
export interface EvidenceItem extends Tenant {
  projectId: Id; deliverableId: Id; versionId: Id; versionNumber: number; key: string; kind: 'issue' | 'thread' | 'requirement'; sourceId: Id; sourceRevision: number | null; label: string; visibility: 'internal' | 'client'; claim: 'done' | 'not_done' | 'alternative' | null; claimNote: string; claimedBy?: Author | null; claimedAt?: Date | null;
  regions: { anchor: Anchor; note: string }[]; keepOut: { anchor: Anchor; note: string }[]; result: 'pass' | 'fail' | 'not_checked'; method: string; coverage: string; suggested?: { result: 'pass' | 'fail'; method: string; note: string; at: Date } | null; confirmedBy?: Author | null; confirmedAt?: Date | null; confirmNote: string; needsReconfirm: boolean; reconfirmReason: string; rev: number;
}
export interface ReviewSession extends Tenant { projectId: Id; title: string; at: Date | null; agenda: { key: string; label: string; issueId?: Id | null; outcome: string; done: boolean }[]; attendees: { name: string; side: 'studio' | 'client'; present: boolean }[]; minutes: string; status: 'planned' | 'closed'; createdBy: Id; closedBy?: Author | null; closedAt?: Date | null }

// ── V2 · scenario, release, rules, campaign ─────────────────────────────────
export interface ScenarioSnapshot extends Tenant { projectId: Id; offerId?: Id | null; title: string; method: string; permissionClass: 'internal'; baseRevision: number | null; input: Record<string, unknown>; output: Record<string, unknown>; missing: string[]; createdBy: Id; appliedAt?: Date | null; appliedTo?: Id | null }
export interface ReleaseLine { key: string; deliverableId: Id; versionId: Id; versionNumber: number; assetId: Id; title: string; displayName: string; bytes: number; format: string; checksum: { method: 'sha256' | 'provider_etag' | 'not_computed'; value: string }; approval: { cycleId: Id | null; decisionIds: Id[]; at: Date | null }; requirementIds: Id[] }
export interface ReleaseGate { key: 'approval' | 'feedback' | 'evidence' | 'scope' | 'payment' | 'rights'; label: string; required: boolean; state: 'pass' | 'fail' | 'unknown'; reason: string; who: 'studio' | 'client' }
export interface ReleaseBundle extends Tenant {
  projectId: Id; number: number; title: string; notes: string; status: 'draft' | 'published' | 'superseded' | 'canceled'; lines: ReleaseLine[]; policy: { version: number; required: ReleaseGate['key'][] }; gatesAtPublish: ReleaseGate[]; manifest: { schema: number; digest: string; signedAt: Date | null } | null; baselineRevision: number | null; invoiceIds: Id[];
  publishedAt?: Date | null; publishedBy?: Author | null; supersedes?: Id | null; supersededBy?: Id | null; createdBy: Id; rev: number; opKey?: string;
}
export interface ReleaseReceipt extends Tenant { projectId: Id; bundleId: Id; lineKey: string | null; kind: 'url_issued' | 'download_started' | 'acknowledged'; actor: Author; at: Date; method: string; limits: string }
export interface RightsDeclaration extends Tenant { projectId: Id; deliverableId: Id | null; label: string; claimant: string; source: string; license: string; channels: string[]; regions: string[]; startsAt: Date | null; expiresAt: Date | null; status: 'declared' | 'unknown'; note: string; by: Author; remindedAt?: Date | null; revokedAt?: Date | null }
export interface BrandRule extends Tenant { orgId: Id; projectId: Id | null; contactId: Id | null; scope: 'brand' | 'project' | 'contact'; rootId: Id; version: number; current: boolean; text: string; check: string; topic: string; source: Source; decisionId?: Id | null; status: 'draft' | 'confirmed' | 'deprecated' | 'forgotten'; proposedBy: Author; confirmedBy?: Author | null; confirmedAt?: Date | null; effectiveAt: Date | null; expiresAt: Date | null; exceptionOf?: Id | null; reason: string }
export interface RuleImpact extends Tenant { orgId: Id; ruleId: Id; ruleVersion: number; status: 'draft' | 'applied' | 'dismissed'; rows: { deliverableId: Id; projectId: Id; title: string; state: 'active' | 'released'; include: boolean }[]; createdBy: Id }
export interface Campaign extends Tenant { projectId: Id; name: string; goal: string; channels: string[]; formats: string[]; locales: string[]; freezeReleased: boolean; createdBy: Id; rev: number; branches: { key: string; name: string; hypothesis: string; status: 'open' | 'chosen' | 'dropped'; by?: Author; at?: Date; rationale?: string }[] }
export interface CampaignCell extends Tenant { projectId: Id; campaignId: Id; channel: string; format: string; locale: string; branch: string; deliverableId: Id | null; ownerId: Id | null; required: string[]; provided: string[]; frozen: boolean; rendition?: { provider: string; preset: string; reviewed: boolean } | null; note: string }
export interface CampaignComponent extends Tenant { projectId: Id; campaignId: Id; name: string; kind: 'logo' | 'copy' | 'image' | 'audio' | 'other'; version: number; value: string; history: { version: number; value: string; by: Author; at: Date; reason: string }[]; usedBy: Id[]; pendingImpact?: { version: number; cells: { cellId: Id; state: 'review' | 'frozen'; include: boolean }[]; by: Author; at: Date } | null }
export interface CommentTranslation extends Tenant { commentId: Id; threadId: Id; projectId: Id; lang: 'vi' | 'en'; text: string; by: Author; method: 'manual' | 'assist'; confirmed: boolean }

// ── V2 · journal ────────────────────────────────────────────────────────────
export interface DomainEvent { _id: Id; eventId: string; schemaVersion: number; type: string; workspaceId: Id; projectId: Id | null; aggregateType: string; aggregateId: Id; aggregateRevision: number; actorId: Id | null; actorKind: 'member' | 'client' | 'system' | 'import'; occurredAt: Date; correlationId: string; causationId: string | null; payload: Record<string, unknown>; imported?: boolean }
export interface Projection { _id: string; workspaceId: Id; projectId: Id; kind: 'decisions'; state: Record<string, unknown>; applied: Record<string, number>; events: number; updatedAt: Date }

export interface SchemaV2 {
  requirements: Requirement; requirementRevisions: RequirementRevision; scopeBaselines: ScopeBaseline; changeOffers: ChangeOffer; decisionRecords: DecisionRecord; dependencyEdges: DependencyEdge; decisionGrants: DecisionGrant;
  feedbackIssues: FeedbackIssue; feedbackCommits: FeedbackCommit; evidenceItems: EvidenceItem; reviewSessions: ReviewSession; scenarioSnapshots: ScenarioSnapshot; releaseBundles: ReleaseBundle; releaseReceipts: ReleaseReceipt; rightsDeclarations: RightsDeclaration;
  brandRules: BrandRule; ruleImpacts: RuleImpact; campaigns: Campaign; campaignCells: CampaignCell; campaignComponents: CampaignComponent; commentTranslations: CommentTranslation; domainEvents: DomainEvent; projections: Projection;
}
export const V2_COLLECTIONS = ['requirements', 'requirementRevisions', 'scopeBaselines', 'changeOffers', 'decisionRecords', 'dependencyEdges', 'decisionGrants', 'feedbackIssues', 'feedbackCommits', 'evidenceItems', 'reviewSessions', 'scenarioSnapshots', 'releaseBundles', 'releaseReceipts', 'rightsDeclarations', 'brandRules', 'ruleImpacts', 'campaigns', 'campaignCells', 'campaignComponents', 'commentTranslations', 'domainEvents', 'projections'] as const satisfies readonly (keyof SchemaV2)[];
