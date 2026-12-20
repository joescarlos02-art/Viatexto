import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(), // Firebase Auth UID
  uid: text('uid').notNull().unique(), // Firebase Auth UID (explicit unique column)
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  role: text('role').notNull().default('writer'), // 'admin' | 'writer'
  avatarColor: text('avatar_color').notNull(),
  totpSecret: text('totp_secret'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  mfaVerifiedUntil: text('mfa_verified_until'),
  planTier: text('plan_tier').notNull().default('free'), // 'free' | 'writer' | 'pro' | 'studio'
  planStatus: text('plan_status').notNull().default('active'), // 'active' | 'trialing' | 'past_due' | 'canceled'
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  planCurrentPeriodEnd: text('plan_current_period_end'),
  termsAcceptedAt: text('terms_accepted_at'),
  isSuspended: boolean('is_suspended').notNull().default(false),
  suspendedReason: text('suspended_reason'),
  lastSeenAt: text('last_seen_at'),
  createdAt: text('created_at').notNull(),
});

export const scripts = pgTable(
  'scripts',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    logline: text('logline').notNull().default(''),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    yjsState: text('yjs_state'), // Base64-encoded Yjs CRDT binary state
    contentFountain: text('content_fountain').notNull().default(''),
    sceneCount: integer('scene_count').notNull().default(0),
    pageCount: integer('page_count').notNull().default(1),
    shareEditToken: text('share_edit_token').notNull().unique(),
    shareViewToken: text('share_view_token').notNull().unique(),
    driveFileId: text('drive_file_id'),
    driveSyncedAt: text('drive_synced_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_scripts_author').on(table.authorId)]
);

export const scriptMembers = pgTable(
  'script_members',
  {
    scriptId: text('script_id')
      .notNull()
      .references(() => scripts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    permission: text('permission').notNull(), // 'owner' | 'edit' | 'view'
    joinedAt: text('joined_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.scriptId, table.userId] })]
);

export const snapshots = pgTable(
  'snapshots',
  {
    id: text('id').primaryKey(),
    scriptId: text('script_id')
      .notNull()
      .references(() => scripts.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    authorName: text('author_name').notNull(),
    label: text('label').notNull(),
    contentFountain: text('content_fountain').notNull(),
    yjsState: text('yjs_state'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_snapshots_script').on(table.scriptId)]
);

export const comments = pgTable(
  'comments',
  {
    id: text('id').primaryKey(),
    scriptId: text('script_id')
      .notNull()
      .references(() => scripts.id, { onDelete: 'cascade' }),
    sceneId: text('scene_id').notNull(),
    sceneHeading: text('scene_heading').notNull(),
    userId: text('user_id').notNull(),
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    resolved: integer('resolved').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_comments_script').on(table.scriptId)]
);

export const userKnowledgeDrives = pgTable(
  'user_knowledge_drives',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    folderId: text('folder_id').notNull(),
    folderName: text('folder_name').notNull(),
    driveMode: text('drive_mode').notNull().default('personal'), // 'personal' | 'collaborative'
    visibility: text('visibility').notNull().default('private'), // 'private' | 'shared'
    lastSyncedAt: text('last_synced_at'),
    lastSummary: text('last_summary'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_user_kb_drives_user').on(table.userId),
    uniqueIndex('uq_user_kb_drives_user_folder').on(table.userId, table.folderId),
  ]
);

export const knowledgeDocuments = pgTable('knowledge_documents', {
  id: text('id').primaryKey(),
  source: text('source').notNull(), // 'gdrive' | 'upload'
  externalId: text('external_id').unique(),
  fileType: text('file_type').notNull(), // 'pdf' | 'docx'
  internalTitle: text('internal_title').notNull(),
  modifiedTime: text('modified_time').notNull(),
  chunkCount: integer('chunk_count').notNull().default(0),
  charCount: integer('char_count').notNull().default(0),
  indexedAt: text('indexed_at').notNull(),
  ownerUserId: text('owner_user_id'),
  visibility: text('visibility').notNull().default('shared'), // 'private' | 'shared'
  folderLinkId: text('folder_link_id'),
});

export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    embeddingJson: text('embedding_json'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_kb_chunks_doc').on(table.documentId)]
);

export const mentorLogs = pgTable(
  'mentor_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    scriptId: text('script_id'),
    actionType: text('action_type').notNull(),
    queryPreview: text('query_preview').notNull(),
    chunksUsed: integer('chunks_used').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_mentor_logs_created').on(table.createdAt)]
);

export const adminLogs = pgTable(
  'admin_logs',
  {
    id: text('id').primaryKey(),
    eventType: text('event_type').notNull(),
    userId: text('user_id'),
    details: text('details').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_admin_logs_created').on(table.createdAt)]
);

export const subscriptionEvents = pgTable(
  'subscription_events',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    provider: text('provider').notNull(), // 'stripe' | 'manual_pix' | 'admin'
    eventType: text('event_type').notNull(),
    externalEventId: text('external_event_id').unique(),
    planTier: text('plan_tier').notNull(),
    amountBrlCents: integer('amount_brl_cents').notNull().default(0),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_sub_events_user').on(table.userId),
    index('idx_sub_events_created').on(table.createdAt),
  ]
);

export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
  updatedBy: text('updated_by'),
});

export const usersRelations = relations(users, ({ many }) => ({
  scripts: many(scripts),
  memberships: many(scriptMembers),
  knowledgeDrives: many(userKnowledgeDrives),
  subscriptionEvents: many(subscriptionEvents),
}));

export const scriptsRelations = relations(scripts, ({ one, many }) => ({
  author: one(users, {
    fields: [scripts.authorId],
    references: [users.id],
  }),
  members: many(scriptMembers),
  snapshots: many(snapshots),
  comments: many(comments),
}));

export const knowledgeDocumentsRelations = relations(knowledgeDocuments, ({ many }) => ({
  chunks: many(knowledgeChunks),
}));

export const knowledgeChunksRelations = relations(knowledgeChunks, ({ one }) => ({
  document: one(knowledgeDocuments, {
    fields: [knowledgeChunks.documentId],
    references: [knowledgeDocuments.id],
  }),
}));
