export type ScreenplayBlockType =
  | 'sceneHeading'
  | 'action'
  | 'character'
  | 'parenthetical'
  | 'dialogue'
  | 'transition';

export type SubscriptionPlanTier = 'free' | 'writer' | 'pro' | 'studio';
export type SubscriptionPlanStatus = 'active' | 'trialing' | 'past_due' | 'canceled';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'writer';
  isOwner?: boolean;
  avatarColor: string;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  planTier?: SubscriptionPlanTier;
  planStatus?: SubscriptionPlanStatus;
  planCurrentPeriodEnd?: string | null;
  termsAcceptedAt?: string | null;
  createdAt?: string;
  freeTrialEndsAt?: string | null;
  freeTrialDaysRemaining?: number | null;
  freeTrialExpired?: boolean;
}

export interface ScriptSummary {
  id: string;
  title: string;
  logline: string;
  author_id: string;
  author_name: string;
  scene_count: number;
  page_count: number;
  drive_file_id: string | null;
  drive_synced_at: string | null;
  permission: 'owner' | 'edit' | 'view';
  created_at: string;
  updated_at: string;
}

export interface ScriptDetail extends ScriptSummary {
  content_fountain: string;
  has_yjs_state: boolean;
  share_edit_token: string | null;
  share_view_token: string;
}

export interface ScriptSnapshot {
  id: string;
  script_id: string;
  author_name: string;
  label: string;
  content_fountain: string;
  created_at: string;
}

export interface ScriptComment {
  id: string;
  script_id: string;
  scene_id: string;
  scene_heading: string;
  user_id: string;
  author_name: string;
  body: string;
  resolved: number;
  created_at: string;
}

export interface SceneItem {
  id: string;
  index: number;
  heading: string;
  pos: number;
  page: number;
}

export interface CharacterItem {
  name: string;
  count: number;
  firstPos: number;
}

export interface SearchMatch {
  pos: number;
  blockType: ScreenplayBlockType;
  snippet: string;
  sceneHeading: string;
}

export interface CollaboratorPresence {
  clientId: number;
  name: string;
  color: string;
}

export interface MentorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'chat' | 'analyze_scene';
  timestamp: string;
}

export interface KnowledgeDocument {
  id: string;
  source: 'gdrive' | 'upload';
  file_type: 'pdf' | 'docx';
  internal_title: string;
  modified_time: string;
  chunk_count: number;
  char_count: number;
  indexed_at: string;
  owner_user_id?: string | null;
  visibility?: 'private' | 'shared';
  folder_link_id?: string | null;
}

export interface UserKnowledgeDriveFolder {
  id: string;
  user_id: string;
  folder_id: string;
  folder_name: string;
  drive_mode: 'personal' | 'collaborative';
  visibility: 'private' | 'shared';
  last_synced_at: string | null;
  last_summary: string | null;
  created_at: string;
  owner_name: string;
  doc_count: number;
}

export interface KnowledgeDriveStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasFolderId: boolean;
  driveDocuments: number;
  uploadDocuments: number;
  totalChunks: number;
  lastSyncedAt: string | null;
}

export interface SemanticHit {
  chunkId: string;
  excerpt: string;
  score: number;
  sourceType: 'gdrive' | 'upload';
  fileType: 'pdf' | 'docx';
}

export interface GenAiUsageSummary {
  totalCalls: number;
  totalTokens: number;
  byModel: Array<{
    model: string;
    calls: number;
    promptTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    operations: string[];
  }>;
  routing: {
    chat: string;
    kbChat: string;
    sceneAnalysis: string;
    embedding: string;
  };
  embeddingCache: {
    hits: number;
    misses: number;
    size: number;
    hitRatePct: number;
  };
}

export type TokenAuditModelCategory =
  | 'flash_lite'
  | 'flash_reasoning'
  | 'embedding'
  | 'other';

export interface TokenAuditMonthlyPoint {
  month: string;
  label: string;
  flashLiteTokens: number;
  flashLiteCalls: number;
  flashReasoningTokens: number;
  flashReasoningCalls: number;
  flashReasoningThinkingTokens: number;
  embeddingTokens: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  calls: number;
  estimatedCostUsd: number;
}

export interface TokenAuditUserRow {
  userId: string;
  userName: string;
  userEmail: string | null;
  calls: number;
  flashLiteCalls: number;
  flashLiteTokens: number;
  flashReasoningCalls: number;
  flashReasoningTokens: number;
  thinkingTokens: number;
  embeddingTokens: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  lastUsedAt: string;
}

export interface TokenAuditEventRow {
  id: string;
  createdAt: string;
  userId: string | null;
  userName: string;
  userEmail: string | null;
  model: string;
  modelCategory: TokenAuditModelCategory;
  operation: string;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  thinkingLevel: string | null;
  durationSec: number | null;
  estimatedCostUsd: number;
}

export interface TokenAuditResponse {
  generatedAt: string;
  monthsWindow: number;
  referenceFxBrlPerUsd: number;
  totals: {
    totalCalls: number;
    totalTokens: number;
    promptTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    flashLiteCalls: number;
    flashLiteTokens: number;
    flashReasoningCalls: number;
    flashReasoningTokens: number;
    embeddingTokens: number;
    activeUsersCount: number;
    flashLiteSharePct: number;
    flashReasoningSharePct: number;
    estimatedCostUsd: number;
  };
  monthly: TokenAuditMonthlyPoint[];
  byUser: TokenAuditUserRow[];
  byModel: Array<{
    model: string;
    category: TokenAuditModelCategory;
    label: string;
    calls: number;
    promptTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>;
  recentEvents: TokenAuditEventRow[];
  embeddingCache: {
    hits: number;
    misses: number;
    size: number;
    hitRatePct: number;
  };
}

export interface AdminMetricsResponse {
  metrics: {
    totalUsers: number;
    totalScripts: number;
    totalSnapshots: number;
    totalComments: number;
    totalMentorQueries: number;
    totalKbDocuments: number;
    totalKbChunks: number;
    totalAdminLogs: number;
    activeRooms: number;
    activeConnections: number;
    dbSizeBytes: number;
    dbPath: string;
  };
  driveStatus: KnowledgeDriveStatus;
  genaiUsage?: GenAiUsageSummary;
  recentLogs: Array<{
    id: string;
    event_type: string;
    details: string;
    created_at: string;
    user_name: string | null;
  }>;
  recentMentorQueries: Array<{
    id: string;
    action_type: string;
    query_preview: string;
    chunks_used: number;
    created_at: string;
    user_name: string | null;
  }>;
}

export interface CompetitorTierBenchmark {
  competitor: 'WriterDuet' | 'Celtx' | 'Final Draft 13';
  planName: string;
  segment: 'entry' | 'pro' | 'studio' | 'education';
  monthlyUsd: number;
  highlights: string;
}

export interface ViaTextoTierPlan {
  id: 'free' | 'writer' | 'pro' | 'studio';
  name: string;
  audience: string;
  billingModel: 'free' | 'subscription';
  marketBaseMonthlyUsd: number;
  lowestCompetitorMonthlyUsd: number;
  discountPct: number;
  viaTextoMonthlyBrl: number;
  viaTextoMonthlyUsd: number;
  estimatedCogsMonthlyUsd: number;
  aiQuotaSummary: string;
  limits: string[];
  strategicRole: string;
}

export interface BusinessModelData {
  generatedAt: string;
  referenceFxBrlPerUsd: number;
  targetDiscountPct: number;
  competitors: CompetitorTierBenchmark[];
  viaTextoPlans: ViaTextoTierPlan[];
  unitEconomicsAssumptions: {
    paymentGatewayPct: number;
    paymentFixedFeeUsd: number;
    infraBaseFixedMonthlyUsd: number;
    defaultMonthlyChurnPct: number;
    educationDiscountPct: number;
  };
  scalabilityPillars: Array<{
    index: string;
    title: string;
    mechanism: string;
    financialImpact: string;
  }>;
  livePlatformBaseline: {
    registeredUsers: number;
    totalScripts: number;
    totalMentorQueries: number;
  };
}

export interface PublicPlanTier {
  id: 'free' | 'writer' | 'pro' | 'studio';
  name: string;
  tagline: string;
  billingModel: 'free' | 'subscription';
  recommended: boolean;
  monthlyBrl: number;
  monthlyUsd: number;
  marketReferenceMonthlyUsd: number;
  aiQuotaSummary: string;
  features: string[];
  ctaLabel: string;
}

export interface PublicPlansCatalog {
  referenceFxBrlPerUsd: number;
  discountPct: number;
  educationDiscountPct: number;
  contactEmail: string;
  plans: PublicPlanTier[];
  featureMatrix: Array<{
    feature: string;
    free: string;
    writer: string;
    pro: string;
    studio: string;
  }>;
  faq: Array<{
    question: string;
    answer: string;
  }>;
}

export interface BillingStatusResponse {
  planTier: SubscriptionPlanTier;
  effectivePlanTier: SubscriptionPlanTier;
  planName: string;
  planStatus: SubscriptionPlanStatus;
  monthlyBrl: number;
  planCurrentPeriodEnd: string | null;
  hasStripeCustomer: boolean;
  stripeConfigured: boolean;
  termsAcceptedAt: string | null;
  freeTrialDaysTotal: number;
  freeTrialEndsAt: string | null;
  freeTrialDaysRemaining: number | null;
  freeTrialExpired: boolean;
  limits: {
    id: SubscriptionPlanTier;
    name: string;
    monthlyBrl: number;
    monthlyBrlCents: number;
    maxCloudScripts: number | null;
    maxMonthlyAiQueries: number;
    maxKbDocuments: number;
    maxDriveFolders: number;
    maxCollaboratorsPerScript: number;
  };
  usage: {
    cloudScripts: number;
    monthlyAiQueries: number;
    kbDocuments: number;
    driveFolders: number;
  };
  recentEvents: Array<{
    id: string;
    provider: string;
    eventType: string;
    planTier: string;
    amountBrlCents: number;
    status: string;
    createdAt: string;
  }>;
}

export interface AdminSubscriptionsResponse {
  stripeConfigured: boolean;
  stripeWebhookConfigured: boolean;
  summary: {
    totalUsers: number;
    paidUsers: number;
    mrrBrl: number;
  };
  subscribers: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    planTier: SubscriptionPlanTier;
    planStatus: SubscriptionPlanStatus;
    monthlyBrl: number;
    hasStripeCustomer: boolean;
    planCurrentPeriodEnd: string | null;
    termsAcceptedAt: string | null;
    createdAt: string;
    freeTrialEndsAt: string | null;
    freeTrialDaysRemaining: number | null;
    freeTrialExpired: boolean;
    scriptCount: number;
    monthlyAiQueries: number;
  }>;
  recentEvents: Array<{
    id: string;
    userId: string | null;
    provider: string;
    eventType: string;
    planTier: string;
    amountBrlCents: number;
    status: string;
    createdAt: string;
  }>;
}

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
}

export type AnnouncementTone = 'info' | 'warning' | 'success';

export interface PublicPlatformStatus {
  allowNewSignups: boolean;
  mentorAiEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcementBanner: string;
  announcementTone: AnnouncementTone;
}

export interface PlatformSettingsState extends PublicPlatformStatus {
  defaultFreeTrialDays: number;
  updatedAt: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface AdminSettingsResponse {
  settings: PlatformSettingsState;
  owner: {
    email: string;
    name: string;
    mfaEnabled: boolean;
    createdAt: string | null;
    lastSeenAt: string | null;
    provisioned: boolean;
  };
}

export interface AdminUserDirectoryRow {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'writer';
  isOwner: boolean;
  avatarColor: string;
  mfaEnabled: boolean;
  isSuspended: boolean;
  suspendedReason: string | null;
  planTier: SubscriptionPlanTier;
  planStatus: SubscriptionPlanStatus;
  monthlyBrl: number;
  planCurrentPeriodEnd: string | null;
  termsAcceptedAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  freeTrialEndsAt: string | null;
  freeTrialDaysRemaining: number | null;
  freeTrialExpired: boolean;
  usage: {
    scripts: number;
    snapshots: number;
    comments: number;
    kbDocuments: number;
    driveFolders: number;
    monthlyAiQueries: number;
    totalAiQueries: number;
  };
}

export interface AdminUsersDirectoryResponse {
  ownerEmail: string;
  summary: {
    totalUsers: number;
    adminCount: number;
    activePaidCount: number;
    suspendedCount: number;
    mfaProtectedAdmins: number;
    expiredFreeTrialCount: number;
  };
  users: AdminUserDirectoryRow[];
}

export interface AdminScriptDirectoryRow {
  id: string;
  title: string;
  logline: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  sceneCount: number;
  pageCount: number;
  snapshotCount: number;
  commentCount: number;
  memberCount: number;
  activeParticipants: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminScriptsResponse {
  totalScripts: number;
  activeRooms: number;
  scripts: AdminScriptDirectoryRow[];
}

export interface AdminKnowledgeResponse {
  documents: Array<{
    id: string;
    source: string;
    fileType: string;
    internalTitle: string;
    chunkCount: number;
    charCount: number;
    visibility: string;
    indexedAt: string;
    ownerUserId: string | null;
    ownerName: string | null;
    ownerEmail: string | null;
  }>;
  driveFolders: Array<{
    id: string;
    folderId: string;
    folderName: string;
    driveMode: string;
    visibility: string;
    lastSyncedAt: string | null;
    lastSummary: string | null;
    createdAt: string;
    ownerUserId: string;
    ownerName: string;
    ownerEmail: string;
    docCount: number;
  }>;
}

export interface AdminAuditLogRow {
  id: string;
  event_type: string;
  details: string;
  created_at: string;
  user_name: string | null;
  user_email: string | null;
}

