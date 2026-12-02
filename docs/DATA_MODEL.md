# Mô hình dữ liệu

Kiểu chính thức: [src/lib/schema.ts](../src/lib/schema.ts). Index: [src/lib/indexes.ts](../src/lib/indexes.ts). Migration có phiên bản: [src/lib/migrations.ts](../src/lib/migrations.ts), chạy bằng `npm run db:migrate` (`-- --dry-run` để xem trước); không tạo index trong request.

## Quy ước

- Mọi collection của tenant có `workspaceId`; test `T01` thử đọc chéo toàn bộ.
- Tiền là số nguyên theo đơn vị nhỏ nhất của loại tiền. VND không nhân 100.
- Thời điểm lưu UTC; hạn trong ngày tính theo múi giờ workspace.
- Không lưu binary. Media chỉ có metadata và `publicId`.
- Token (phiên, lời mời, đặt lại mật khẩu, khách mời, API key) lưu dạng băm; ngoại lệ là token lịch ICS (SECURITY §Ngoại lệ). Bí mật cần đọc lại (TOTP, webhook) mã hoá AES-256-GCM có phiên bản khoá.
- `revision` dùng cho cập nhật có điều kiện; thao tác lặp dùng `opKey` hoặc `dedupeKey` duy nhất.

## Ranh giới transaction

| Nghiệp vụ | Bảng ghi cùng nhau |
|---|---|
| Nhận lời mời | invitations, memberships hoặc clientContacts, usageCounters |
| Finalize upload | uploadIntents, mediaAssets, assetVersions, quotaReservations, usageCounters |
| Quyết định duyệt | reviewDecisions, reviewCycles, deliverables, notifications, jobs |
| Xác nhận tiền studio | studioPayments, studioPaymentAllocations, studioInvoices |
| Kích hoạt gói | saasOrders, saasPayments, saasLedger, saasSubscriptions |
| Dùng credit | serviceCreditLedger, clientOrgs, requests |

## Lưu trữ và dọn dẹp

| Loại | Thời hạn |
|---|---|
| Phiên, token, rate limit | TTL; hạn luôn được kiểm tra trong truy vấn, TTL chỉ để dọn |
| Job thành công | 14 ngày |
| Thông báo | 180 ngày |
| Lịch sử webhook, email | 30 và 90 ngày |
| Media đã xoá mềm | theo `retentionDays` của workspace, sau đó job xoá ở provider |
| Duyệt, sổ tiền, nhật ký | Không tự xoá. Cần chủ dự án quyết định thời hạn (SEC-10) |

## Collection

<!-- gen:collections -->
### users

Cấp nền tảng hoặc cá nhân.

Trường: `email`, `emailVerifiedAt`, `name`, `avatarAssetId`, `locale`, `timezone`, `theme`, `status`, `deletionAt`, `passwordHash`, `mfa`, `platformRoles`, `isDemo`, `trialUsedAt`, `referralCode`, `referredBy`, `prefs`, `push`, `consents`, `lastWorkspaceId`, `calToken`, `utm`.

Index: `email` duy nhất · `referralCode` duy nhất có điều kiện.

### authAccounts

Cấp nền tảng hoặc cá nhân.

Trường: `provider`, `subject`, `email`, `emailVerified`.

Index: `provider, subject` duy nhất · `userId`.

### sessions

Cấp nền tảng hoặc cá nhân.

Trường: `pid`, `userId`, `createdAt`, `lastSeenAt`, `expiresAt`, `authAt`, `mfaPending`, `ua`, `demo`.

Index: `userId, lastSeenAt ↓` · `pid` duy nhất · `expiresAt` TTL.

### authTokens

Cấp nền tảng hoặc cá nhân.

Trường: `type`, `userId`, `email`, `expiresAt`, `usedAt`, `createdAt`, `attempts`, `data`.

Index: `email, type` · `expiresAt` TTL.

### recoveryCodes

Cấp nền tảng hoặc cá nhân.

Trường: `hash`, `usedAt`.

Index: `userId`.

### workspaces

Cấp nền tảng hoặc cá nhân.

Trường: `slug`, `name`, `industry`, `timezone`, `currency`, `ownerId`, `status`, `statusReason`, `closeAt`, `branding`, `policies`, `onboarding`, `bank`, `seq`, `cohort`, `showcase`, `isDemo`, `demoExpiresAt`, `ownerTransfer`, `uploadsBlocked`.

Index: `slug` duy nhất · `ownerId` · `status, createdAt ↓` · `demoExpiresAt`.

### memberships

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `role`, `status`, `grants`, `customRoleId`, `title`, `weeklyHours`, `permVersion`.

Index: `workspaceId, userId` duy nhất · `userId, status`.

### customRoles

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `base`, `grants`.

Index: `workspaceId, name` duy nhất.

### groups

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `leadUserId`, `memberIds`, `visibility`.

Index: `workspaceId, name` duy nhất.

### invitations

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `tokenHash`, `kind`, `email`, `role`, `contactId`, `projectIds`, `roles`, `billing`, `expiresAt`, `status`, `invitedBy`, `acceptedBy`, `sentCount`.

Index: `tokenHash` duy nhất · `workspaceId, status, createdAt ↓` · `email, status`.

### guestLinks

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `deliverableId`, `label`, `email`, `requireEmail`, `roles`, `expiresAt`, `revokedAt`, `createdBy`, `uses`.

Index: `tokenHash` duy nhất · `workspaceId, deliverableId`.

### guestSessions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `linkId`, `workspaceId`, `name`, `email`, `expiresAt`, `createdAt`.

Index: `linkId` · `expiresAt` TTL.

### clientOrgs

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `name`, `legalName`, `taxCode`, `address`, `website`, `billingEmail`, `status`, `ownerId`, `creditBalance`, `maxActiveRequests`.

Index: `workspaceId, status, name`.

### clientContacts

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `name`, `email`, `phone`, `title`, `userId`, `status`, `billing`, `canInvite`.

Index: `workspaceId, orgId` · `userId, status` · `workspaceId, orgId, email` duy nhất.

### clientAccess

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `contactId`, `orgId`, `userId`, `roles`.

Index: `workspaceId, projectId, contactId` duy nhất · `workspaceId, contactId`.

### clientNotes

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `body`, `authorId`, `authorName`.

Index: `workspaceId, orgId, createdAt ↓`.

### brandKits

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `version`, `colors`, `fonts`, `guideline`, `assetIds`, `createdBy`, `current`.

Index: `workspaceId, orgId, version` duy nhất.

### leads

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `company`, `email`, `phone`, `stage`, `ownerId`, `source`, `nextAction`, `nextAt`, `brief`, `valueMinor`, `consentAt`, `convertedOrgId`, `revision`.

Index: `workspaceId, stage, createdAt ↓`.

### marketingLeads

Cấp nền tảng hoặc cá nhân.

Trường: `email`, `company`, `message`, `consentAt`, `consentVersion`, `status`, `utm`, `note`.

Index: `status, createdAt ↓`.

### requests

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `creditsSpent`, `number`, `orgId`, `contactId`, `createdBy`, `serviceId`, `formVersionId`, `status`, `title`, `answers`, `snapshot`, `attachments`, `priority`, `order`, `assigneeId`, `dueAt`, `decisionReason`, `projectId`, `revision`, `opKey`, `checklist`, `override`, `submittedAt`, `source`.

Index: `workspaceId, number` duy nhất · `workspaceId, opKey` duy nhất có điều kiện · `workspaceId, status, createdAt ↓, _id ↓` · `workspaceId, orgId, status`.

### services

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `description`, `outputs`, `slaDays`, `priceMinor`, `currency`, `showPrice`, `conditions`, `formTemplateId`, `active`, `creditCost`.

Index: `workspaceId, active`.

### formTemplates

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `currentVersionId`, `version`, `archived`.

Index: `workspaceId`.

### formVersions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `version`, `fields`, `createdBy`.

Index: `templateId, version` duy nhất.

### projects

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `number`, `name`, `description`, `orgId`, `status`, `startAt`, `dueAt`, `completedAt`, `dueSnapshot`, `visibility`, `managerId`, `revisionCap`, `gate`, `currency`, `budgetMinutes`, `budgetMinor`, `budgetThresholds`, `template`, `requestId`, `quoteId`, `custom`, `clientSummary`, `createdBy`, `revision`, `prevStatus`, `checklist`, `folders`, `extraRevisions`, `baselineRevision`, `releaseOnly`.

Index: `workspaceId, number` duy nhất · `workspaceId, status, createdAt ↓, _id ↓` · `workspaceId, orgId` · `workspaceId, requestId` duy nhất có điều kiện · `workspaceId, quoteId` duy nhất có điều kiện.

### projectMembers

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `userId`, `role`.

Index: `workspaceId, projectId, userId` duy nhất · `workspaceId, userId`.

### milestones

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `title`, `ownerId`, `dueAt`, `status`, `requiresApproval`, `clientVisible`, `order`, `completedAt`, `changeRequestId`.

Index: `workspaceId, projectId, order`.

### tasks

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `title`, `description`, `status`, `assigneeId`, `priority`, `startAt`, `dueAt`, `labels`, `checklist`, `attachments`, `order`, `milestoneId`, `estimateMinutes`, `blockedBy`, `custom`, `source`, `createdBy`, `revision`, `completedAt`, `opKey`.

Index: `workspaceId, projectId, status, order` · `workspaceId, assigneeId, status, dueAt` · `workspaceId, source.threadId` duy nhất có điều kiện · `workspaceId, opKey` duy nhất có điều kiện.

### projectTemplates

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `industry`, `version`, `rootId`, `current`, `description`, `builtin`, `body`, `revisionCap`, `clientSummary`, `milestones`, `tasks`, `deliverables`, `checklist`.

Index: `workspaceId, rootId, version` duy nhất.

### customFields

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `key`, `label`, `type`, `options`.

Index: `workspaceId, entity, key` duy nhất.

### savedViews

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `scope`, `name`, `query`, `shared`.

Index: `workspaceId, userId, scope`.

### mediaAssets

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `provider`, `cloud`, `publicId`, `providerAssetId`, `providerVersion`, `resourceType`, `deliveryType`, `format`, `mime`, `bytes`, `width`, `height`, `durationMs`, `checksum`, `ownerId`, `ownerKind`, `projectId`, `orgId`, `deliverableId`, `kind`, `purpose`, `name`, `folder`, `tags`, `status`, `isPublic`, `clientVisible`, `error`, `deletedAt`, `deletedBy`.

Index: `provider, cloud, resourceType, publicId` duy nhất · `workspaceId, projectId, status, createdAt ↓` · `status, updatedAt`.

### uploadIntents

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `userId`, `actorKind`, `projectId`, `orgId`, `deliverableId`, `purpose`, `kind`, `provider`, `publicId`, `folder`, `maxBytes`, `declared`, `status`, `expiresAt`, `assetId`, `error`, `policyVersion`, `clientVisible`, `attempts`.

Index: `publicId` duy nhất · `workspaceId, createdAt ↓` · `status, expiresAt`.

### quotaReservations

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `bytes`, `status`, `expiresAt`.

Index: `intentId` duy nhất · `status, expiresAt`.

### usageCounters

Cấp nền tảng hoặc cá nhân.

Trường: `workspaceId`, `key`, `used`, `reserved`, `updatedAt`.

Index: `workspaceId`.

### deliverables

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `title`, `kind`, `milestoneId`, `ownerId`, `versionSeq`, `currentVersionId`, `currentVersionNumber`, `publishedVersionId`, `publishedVersionNumber`, `status`, `dueAt`, `revisionCap`, `revisionsUsed`, `gate`, `handoverAt`, `threadSeq`, `revision`, `deletedAt`, `approvedVersionId`, `activeCycleId`, `order`, `showcase`.

Index: `workspaceId, projectId, order` · `workspaceId, status`.

### assetVersions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `number`, `assetId`, `changelog`, `resolvedThreadIds`, `restoredFrom`, `publishedAt`, `publishedBy`, `status`, `createdBy`, `createdByName`, `snapshot`, `subtitles`, `lang`, `cues`.

Index: `deliverableId, number` duy nhất · `workspaceId, projectId` · `assetId`.

### reviewCycles

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `deliverableId`, `projectId`, `versionId`, `versionNumber`, `status`, `policy`, `reviewers`, `dueAt`, `message`, `terms`, `requestedBy`, `requestedByName`, `decidedAt`, `canceledReason`, `roundCounted`, `remindedAt`, `overdueNotifiedAt`, `nudgedAt`, `decisionCount`, `active`.

Index: `deliverableId` duy nhất có điều kiện · `workspaceId, projectId, createdAt ↓` · `workspaceId, status, dueAt` · `reviewers.userId, status`.

### reviewDecisions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `deliverableId`, `projectId`, `versionId`, `contactId`, `userId`, `decision`, `note`, `opKey`, `snapshot`.

Index: `cycleId, contactId` duy nhất · `workspaceId, projectId`.

### threads

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `scope`, `projectId`, `deliverableId`, `versionId`, `versionNumber`, `number`, `visibility`, `anchor`, `status`, `important`, `intent`, `issueId`, `title`, `author`, `taskId`, `commentCount`, `lastAt`, `watchers`, `resolvedBy`, `resolvedAt`, `opKey`, `deletedAt`.

Index: `workspaceId, versionId, number` · `workspaceId, projectId, scope, lastAt ↓` · `workspaceId, opKey` duy nhất có điều kiện.

### comments

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `deliverableId`, `versionId`, `visibility`, `body`, `author`, `editedAt`, `deletedAt`, `history`, `reactions`, `mentions`, `opKey`, `voice`.

Index: `workspaceId, threadId, createdAt` · `workspaceId, projectId, createdAt ↓` · `workspaceId, opKey` duy nhất có điều kiện.

### presence

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `workspaceId`, `deliverableId`, `actor`, `kind`, `name`, `orgIds`, `version`, `at`, `expiresAt`.

Index: `deliverableId, at ↓` · `workspaceId` · `expiresAt` TTL.

### changeRequests

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `orgId`, `deliverableId`, `title`, `description`, `amountMinor`, `currency`, `deadlineDays`, `extraRevisions`, `status`, `decision`, `invoiceId`, `milestoneId`, `createdBy`, `revision`, `startPolicy`, `unlockedAt`.

Index: `workspaceId, number` duy nhất · `workspaceId, projectId, status`.

### quotes

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `number`, `version`, `rootId`, `orgId`, `title`, `status`, `scope`, `timeline`, `terms`, `revisionCap`, `schedule`, `validUntil`, `sentAt`, `decision`, `projectId`, `invoicedAt`, `createdBy`, `revision`, `templateRef`.

Index: `workspaceId, rootId, version` duy nhất · `workspaceId, status, createdAt ↓` · `workspaceId, orgId`.

### quoteTemplates

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `version`, `rootId`, `current`, `body`.

Index: `workspaceId, rootId, version` duy nhất.

### studioInvoices

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `number`, `orgId`, `projectId`, `title`, `status`, `dueAt`, `issuedAt`, `voidReason`, `snapshot`, `notes`, `reference`, `paidMinor`, `creditedMinor`, `quoteId`, `scheduleIndex`, `changeRequestId`, `sourceKey`, `createdBy`, `revision`, `kind`, `remindedAt`.

Index: `workspaceId, number` duy nhất · `workspaceId, reference` duy nhất · `workspaceId, sourceKey` duy nhất có điều kiện · `workspaceId, status, dueAt` · `workspaceId, orgId` · `workspaceId, projectId`.

### studioPayments

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `amountMinor`, `currency`, `reference`, `method`, `status`, `invoiceId`, `submittedBy`, `evidenceAssetId`, `evidenceNote`, `receivedAt`, `verifiedBy`, `verifiedByName`, `verifiedAt`, `reason`, `bankRef`, `allocatedMinor`, `refundedMinor`, `opKey`.

Index: `workspaceId, opKey` duy nhất · `workspaceId, bankRef` duy nhất có điều kiện · `workspaceId, status, createdAt ↓`.

### studioPaymentAllocations

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `invoiceId`, `amountMinor`, `currency`, `kind`, `by`, `note`.

Index: `workspaceId, invoiceId` · `workspaceId, paymentId`.

### studioAdjustments

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `invoiceId`, `paymentId`, `amountMinor`, `currency`, `status`, `reason`, `requestedBy`, `confirmedBy`, `confirmedAt`, `bankRef`, `opKey`.

Index: `workspaceId, opKey` duy nhất · `workspaceId, createdAt ↓`.

### retainers

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `name`, `unit`, `quota`, `balance`, `rolloverCap`, `allowNegative`, `periodStart`, `periodEnd`, `status`, `revision`, `priceMinor`, `currency`.

Index: `workspaceId, orgId`.

### studioRetainerLedger

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `type`, `amount`, `balanceAfter`, `ref`, `note`, `by`, `opKey`.

Index: `retainerId, opKey` duy nhất · `workspaceId, retainerId, createdAt ↓`.

### recurringInvoices

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `title`, `pricing`, `everyMonths`, `nextAt`, `dueDays`, `active`, `runs`.

Index: `active, nextAt`.

### planCatalogVersions

Cấp nền tảng hoặc cá nhân.

Trường: `version`, `name`, `tagline`, `features`, `limits`, `prices`, `trialDays`, `priceLabel`, `status`, `order`, `audience`.

Index: `code, version` duy nhất.

### saasSubscriptions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `planVersion`, `status`, `periodStart`, `periodEnd`, `graceUntil`, `cancelAtPeriodEnd`, `scheduled`, `revision`, `lastOrderId`, `remindedFor`.

Index: `workspaceId` duy nhất · `status, periodEnd`.

### saasOrders

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `kind`, `plan`, `months`, `currency`, `listMinor`, `discountMinor`, `amountMinor`, `couponCode`, `status`, `buyerId`, `buyerNote`, `reason`, `expiresAt`, `confirmedAt`, `workspaceName`, `revision`.

Index: `code` duy nhất · `workspaceId, createdAt ↓` · `status, createdAt ↓`.

### saasPayments

Cấp nền tảng hoặc cá nhân.

Trường: `orderId`, `amountMinor`, `currency`, `bankRef`, `receivedAt`, `status`, `confirmedBy`, `confirmedByName`, `source`, `reason`, `opKey`, `refundedMinor`.

Index: `bankRef` duy nhất · `opKey` duy nhất · `status, createdAt ↓`.

### saasLedger

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `orderId`, `paymentId`, `amountMinor`, `currency`, `key`, `note`, `by`, `effect`.

Index: `key` duy nhất · `workspaceId, createdAt ↓`.

### entitlementOverrides

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `limits`, `reason`, `expiresAt`, `by`, `revokedAt`.

Index: `workspaceId, expiresAt`.

### coupons

Cấp nền tảng hoặc cá nhân.

Trường: `percentBp`, `amountMinor`, `currency`, `planCodes`, `maxRedemptions`, `redeemed`, `expiresAt`, `active`, `note`, `perWorkspace`.

Index: `code` duy nhất.

### couponRedemptions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `orderId`, `status`.

Index: `orderId` duy nhất · `couponId, workspaceId`.

### runningTimers

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `workspaceId`, `userId`, `projectId`, `taskId`, `note`, `startedAt`, `billable`.

Index: `workspaceId`.

### timeEntries

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `taskId`, `startedAt`, `endedAt`, `minutes`, `note`, `billable`, `billRateMinor`, `costRateMinor`, `currency`, `status`, `invoiceId`, `week`, `history`, `retainerId`, `opKey`, `deletedAt`.

Index: `workspaceId, userId, week` · `workspaceId, projectId, startedAt ↓` · `workspaceId, opKey` duy nhất có điều kiện.

### timesheets

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `week`, `status`, `minutes`, `decidedBy`, `note`.

Index: `workspaceId, userId, week` duy nhất.

### rateCards

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `billRateMinor`, `costRateMinor`, `currency`, `from`, `by`.

Index: `workspaceId, userId, from ↓`.

### notifications

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `type`, `title`, `body`, `href`, `readAt`, `projectId`, `audience`, `dedupeKey`, `emailState`.

Index: `userId, dedupeKey` duy nhất · `userId, workspaceId, createdAt ↓` · `userId, readAt`.

### emailDeliveries

Cấp nền tảng hoặc cá nhân.

Trường: `to`, `template`, `locale`, `data`, `status`, `attempts`, `dedupeKey`, `providerId`, `error`, `sentAt`, `recheck`.

Index: `dedupeKey` duy nhất · `status, createdAt ↓`.

### _id

Cấp nền tảng hoặc cá nhân.



Index: chỉ `_id`.

### reason

Cấp nền tảng hoặc cá nhân.



Index: chỉ `_id`.

### activityEvents

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `orgId`, `type`, `audience`, `actor`, `text`, `finance`, `ref`.

Index: `workspaceId, projectId, createdAt ↓, _id ↓` · `workspaceId, createdAt ↓, _id ↓`.

### auditEvents

Cấp nền tảng hoặc cá nhân.

Trường: `workspaceId`, `actorId`, `actorName`, `action`, `target`, `data`, `requestId`.

Index: `workspaceId, createdAt ↓` · `scope, createdAt ↓`.

### securityEvents

Cấp nền tảng hoặc cá nhân.

Trường: `key`, `userId`, `workspaceId`, `data`.

Index: `type, createdAt ↓` · `createdAt` TTL.

### jobs

Cấp nền tảng hoặc cá nhân.

Trường: `payload`, `workspaceId`, `status`, `runAt`, `attempt`, `maxAttempts`, `lockedUntil`, `leaseOwner`, `dedupeKey`, `lastErrorCode`, `finishedAt`.

Index: `dedupeKey` duy nhất · `status, runAt` · `status, lockedUntil`.

### webhookEndpoints

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `events`, `secretEnc`, `active`, `failures`, `createdBy`.

Index: `workspaceId`.

### webhookDeliveries

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `event`, `eventId`, `payload`, `status`, `attempts`, `responseStatus`, `error`, `deliveredAt`.

Index: `endpointId, eventId` duy nhất · `workspaceId, createdAt ↓`.

### webhookEvents

Cấp nền tảng hoặc cá nhân.

Trường: `eventId`, `type`, `status`, `payload`, `error`.

Index: `provider, eventId` duy nhất.

### idempotencyRecords

Cấp nền tảng hoặc cá nhân.

Trường: `bodyHash`, `result`, `createdAt`, `expiresAt`.

Index: `expiresAt` TTL.

### rateLimits

Cấp nền tảng hoặc cá nhân.

Trường: `count`, `expiresAt`.

Index: `expiresAt` TTL.

### apiKeys

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `prefix`, `hash`, `scopes`, `expiresAt`, `revokedAt`, `lastUsedAt`, `createdBy`, `origins`.

Index: `hash` duy nhất · `workspaceId`.

### automationRules

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `event`, `conditions`, `action`, `active`, `runs`, `lastRunAt`, `createdBy`.

Index: `workspaceId, event, active`.

### scheduledReports

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `every`, `nextAt`, `userId`, `active`, `lastRunAt`, `lastStatus`.

Index: `active, nextAt`.

### featureFlags

Cấp nền tảng hoặc cá nhân.

Trường: `enabled`, `workspaceIds`, `description`, `updatedAt`, `updatedBy`, `previous`.

Index: chỉ `_id`.

### announcements

Cấp nền tảng hoặc cá nhân.

Trường: `title`, `body`, `from`, `to`, `active`, `by`.

Index: `active, from`.

### systemState

Cấp nền tảng hoặc cá nhân.

Trường: `maintenance`, `message`, `updatedAt`.

Index: chỉ `_id`.

### abuseReports

Cấp nền tảng hoặc cá nhân.

Trường: `reporterId`, `email`, `target`, `reason`, `status`, `resolution`, `appeal`.

Index: `status, createdAt ↓`.

### supportTickets

Cấp nền tảng hoặc cá nhân.

Trường: `userId`, `subject`, `status`, `messages`.

Index: `status, updatedAt ↓` · `userId`.

### supportGrants

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `staffId`, `scope`, `grantedBy`, `expiresAt`, `revokedAt`, `used`, `reason`.

Index: `workspaceId, expiresAt`.

### surveys

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `contactId`, `userId`, `score`, `comment`, `testimonialConsent`, `testimonialText`, `published`, `name`.

Index: `projectId, contactId` duy nhất · `workspaceId`.

### referrals

Cấp nền tảng hoặc cá nhân.

Trường: `referredId`, `workspaceId`, `status`, `couponId`, `reason`.

Index: `referredId` duy nhất · `referrerId`.

### productEvents

Cấp nền tảng hoặc cá nhân.

Trường: `type`, `workspaceId`, `userId`, `at`, `once`, `props`.

Index: `type, at ↓` · `once` duy nhất có điều kiện.

### serviceCreditLedger

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `type`, `amount`, `balanceAfter`, `note`, `opKey`, `by`, `expiresAt`, `remaining`.

Index: `workspaceId, opKey` duy nhất · `workspaceId, orgId, createdAt ↓`.

### aiUsage

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `feature`, `inputTokens`, `outputTokens`, `costMicroCents`, `seconds`, `month`.

Index: `workspaceId, month`.

### aiDrafts

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `refId`, `content`, `status`, `by`, `sources`.

Index: `workspaceId, createdAt ↓`.

### appliedAt

Cấp nền tảng hoặc cá nhân.



Index: chỉ `_id`.

### requirements

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `number`, `text`, `criteria`, `topic`, `source`, `ownerId`, `visibility`, `status`, `unclear`, `revision`, `createdBy`, `agreedRevision`.

Index: `workspaceId, projectId, number` duy nhất · `workspaceId, projectId, status`.

### requirementRevisions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `requirementId`, `revision`, `text`, `criteria`, `visibility`, `by`, `reason`.

Index: `requirementId, revision` duy nhất · `workspaceId, projectId`.

### scopeBaselines

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `revision`, `status`, `items`, `requirements`, `revisionCap`, `deadline`, `currency`, `feeMinor`, `notes`, `origin`, `offerId`, `unconfirmed`, `acceptance`, `declined`, `sentAt`, `createdBy`, `rev`.

Index: `workspaceId, projectId, revision` duy nhất · `projectId` duy nhất có điều kiện · `offerId` duy nhất có điều kiện.

### changeOffers

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `number`, `title`, `ask`, `source`, `baseBaselineId`, `baseRevision`, `proposed`, `delta`, `classification`, `assumptions`, `options`, `currency`, `expiresAt`, `status`, `staleReason`, `sentAt`, `createdBy`, `rev`, `acceptance`, `declined`, `value`.

Index: `workspaceId, number` duy nhất · `workspaceId, projectId, status` · `status, expiresAt`.

### decisionRecords

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `number`, `topic`, `question`, `options`, `selected`, `rationale`, `authority`, `by`, `sources`, `scope`, `visibility`, `status`, `supersedes`, `supersededBy`, `opKey`.

Index: `workspaceId, projectId, number` duy nhất · `workspaceId, opKey` duy nhất · `workspaceId, projectId, status, createdAt ↓`.

### dependencyEdges

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `from`, `rel`, `to`, `visibility`, `by`, `note`.

Index: `workspaceId, from.type, from.id, rel, to.type, to.id` duy nhất · `workspaceId, projectId, to.id` · `workspaceId, projectId, from.id`.

### decisionGrants

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `topic`, `contactId`, `kind`, `grantedBy`, `grantedByContactId`, `expiresAt`, `revokedAt`.

Index: `workspaceId, projectId, topic, contactId`.

### feedbackIssues

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `deliverableId`, `versionId`, `versionNumber`, `number`, `title`, `topic`, `members`, `conflict`, `conflictNote`, `status`, `question`, `options`, `recommendation`, `dueAt`, `packetAt`, `ballots`, `decisionId`, `remindedAt`, `createdBy`, `rev`.

Index: `workspaceId, projectId, number` duy nhất · `workspaceId, deliverableId, status` · `workspaceId, status, dueAt`.

### feedbackCommits

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `deliverableId`, `versionNumber`, `number`, `issueIds`, `threadIds`, `summary`, `by`, `amends`, `opKey`.

Index: `workspaceId, opKey` duy nhất · `workspaceId, deliverableId, versionNumber`.

### evidenceItems

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `deliverableId`, `versionId`, `versionNumber`, `key`, `kind`, `sourceId`, `sourceRevision`, `label`, `visibility`, `claim`, `claimNote`, `claimedBy`, `claimedAt`, `regions`, `keepOut`, `result`, `method`, `coverage`, `suggested`, `confirmedBy`, `confirmedAt`, `confirmNote`, `needsReconfirm`, `reconfirmReason`, `rev`.

Index: `versionId, key` duy nhất · `workspaceId, projectId, deliverableId`.

### reviewSessions

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `title`, `at`, `agenda`, `attendees`, `minutes`, `status`, `createdBy`, `closedBy`, `closedAt`.

Index: `workspaceId, projectId, createdAt ↓`.

### scenarioSnapshots

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `offerId`, `title`, `method`, `permissionClass`, `baseRevision`, `input`, `output`, `missing`, `createdBy`, `appliedAt`, `appliedTo`.

Index: `workspaceId, projectId, createdAt ↓`.

### releaseBundles

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `number`, `title`, `notes`, `status`, `lines`, `policy`, `gatesAtPublish`, `manifest`, `baselineRevision`, `invoiceIds`, `publishedAt`, `publishedBy`, `supersedes`, `supersededBy`, `createdBy`, `rev`, `opKey`.

Index: `workspaceId, projectId, number` duy nhất · `workspaceId, opKey` duy nhất có điều kiện · `workspaceId, projectId, status`.

### releaseReceipts

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `bundleId`, `lineKey`, `kind`, `actor`, `at`, `method`, `limits`.

Index: `workspaceId, bundleId, at ↓`.

### rightsDeclarations

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `deliverableId`, `label`, `claimant`, `source`, `license`, `channels`, `regions`, `startsAt`, `expiresAt`, `status`, `note`, `by`, `remindedAt`, `revokedAt`.

Index: `workspaceId, projectId` · `expiresAt`.

### brandRules

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `projectId`, `contactId`, `scope`, `rootId`, `version`, `current`, `text`, `check`, `topic`, `source`, `decisionId`, `status`, `proposedBy`, `confirmedBy`, `confirmedAt`, `effectiveAt`, `expiresAt`, `exceptionOf`, `reason`.

Index: `workspaceId, rootId, version` duy nhất · `workspaceId, orgId, current`.

### ruleImpacts

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `ruleId`, `ruleVersion`, `status`, `rows`, `createdBy`.

Index: `workspaceId, orgId, createdAt ↓`.

### campaigns

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `name`, `goal`, `channels`, `formats`, `locales`, `freezeReleased`, `createdBy`, `rev`, `branches`.

Index: `workspaceId, projectId`.

### campaignCells

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `campaignId`, `channel`, `format`, `locale`, `branch`, `deliverableId`, `ownerId`, `required`, `provided`, `frozen`, `rendition`, `note`.

Index: `campaignId, channel, format, locale, branch` duy nhất · `workspaceId, deliverableId`.

### campaignComponents

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `campaignId`, `name`, `kind`, `version`, `value`, `history`, `usedBy`, `pendingImpact`, `cells`, `by`, `at`.

Index: `workspaceId, campaignId`.

### commentTranslations

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `threadId`, `projectId`, `lang`, `text`, `by`, `method`, `confirmed`.

Index: `commentId, lang` duy nhất · `workspaceId, threadId`.

### domainEvents

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `eventId`, `schemaVersion`, `type`, `workspaceId`, `projectId`, `aggregateType`, `aggregateId`, `aggregateRevision`, `actorId`, `actorKind`, `occurredAt`, `correlationId`, `causationId`, `payload`, `imported`.

Index: `eventId` duy nhất · `aggregateId, aggregateRevision, type` duy nhất · `workspaceId, projectId, occurredAt, _id` · `correlationId`.

### projections

Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).

Trường: `workspaceId`, `projectId`, `kind`, `state`, `applied`, `events`, `updatedAt`.

Index: `workspaceId`.

<!-- /gen:collections -->
