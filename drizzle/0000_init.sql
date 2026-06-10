CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"type" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidate_slots" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role_slug" text NOT NULL,
	"mandatory" boolean NOT NULL,
	"status" text NOT NULL,
	"acceptance_estimate" real NOT NULL,
	"reciprocal_score" real NOT NULL,
	"response_source" text,
	"responded_at" timestamp with time zone,
	"commitment_hash" text,
	"wallet_address" text,
	"wallet_pub_key" text,
	"wallet_signature" text,
	"simulated_response_at" timestamp with time zone,
	"attended" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" text PRIMARY KEY NOT NULL,
	"territory_id" text NOT NULL,
	"template_id" text NOT NULL,
	"template_version" integer NOT NULL,
	"title" text NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"origin" text NOT NULL,
	"origin_intent_id" text,
	"proposer_user_id" text,
	"zone_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"commitment_deadline" timestamp with time zone NOT NULL,
	"dispute_window_minutes" integer NOT NULL,
	"capacity" integer NOT NULL,
	"roles" jsonb NOT NULL,
	"asset_terms" jsonb NOT NULL,
	"context" jsonb NOT NULL,
	"outcome_spec" text NOT NULL,
	"content_hash" text NOT NULL,
	"nonce" text NOT NULL,
	"is_material" boolean NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"formed_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidates_schedule_chk" CHECK ("candidates"."scheduled_end" > "candidates"."scheduled_start" and "candidates"."commitment_deadline" <= "candidates"."scheduled_start")
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_id" text NOT NULL,
	"inference_record_id" text,
	"policy_version" text NOT NULL,
	"eligibility" jsonb NOT NULL,
	"probability" real,
	"probability_lower" real,
	"ci_width" real,
	"expected_gain" real,
	"cvar" real,
	"score" real,
	"action" text NOT NULL,
	"propensity" real NOT NULL,
	"exploration_draw" real,
	"reasons" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decisions_candidate_id_unique" UNIQUE("candidate_id"),
	CONSTRAINT "decisions_propensity_chk" CHECK ("decisions"."propensity" > 0 and "decisions"."propensity" <= 1)
);
--> statement-breakpoint
CREATE TABLE "generation_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"territory_id" text NOT NULL,
	"triggered_by" text,
	"origin" text NOT NULL,
	"considered" integer NOT NULL,
	"feasible" integer NOT NULL,
	"generated" integer NOT NULL,
	"rejections" jsonb NOT NULL,
	"candidate_ids" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" text NOT NULL,
	"scope" text NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_scope_key_pk" PRIMARY KEY("user_id","scope","key")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"modes" text[] NOT NULL,
	"credential_required" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"version" integer NOT NULL,
	"mode" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"roles" jsonb NOT NULL,
	"min_size" integer NOT NULL,
	"max_size" integer NOT NULL,
	"duration_minutes" integer NOT NULL,
	"risk_tier" text NOT NULL,
	"venue_kinds" text[] NOT NULL,
	"asset_terms" jsonb NOT NULL,
	"policy" jsonb NOT NULL,
	"evidence_rule" text NOT NULL,
	"outcome_spec" text NOT NULL,
	"dispute_window_minutes" integer NOT NULL,
	"content_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "templates_size_chk" CHECK ("templates"."max_size" >= "templates"."min_size")
);
--> statement-breakpoint
CREATE TABLE "territories" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"cell_size_km" real NOT NULL,
	"is_demo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "territories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "venues" (
	"id" text PRIMARY KEY NOT NULL,
	"territory_id" text NOT NULL,
	"zone_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"capacity" integer NOT NULL,
	"risk_tier" text NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"accessibility" text DEFAULT '' NOT NULL,
	"meeting_point" text NOT NULL,
	CONSTRAINT "venues_capacity_chk" CHECK ("venues"."capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "zones" (
	"id" text PRIMARY KEY NOT NULL,
	"territory_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"q" integer NOT NULL,
	"r" integer NOT NULL,
	"description" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blocks" (
	"blocker_id" text NOT NULL,
	"blocked_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocks_blocker_id_blocked_id_pk" PRIMARY KEY("blocker_id","blocked_id"),
	CONSTRAINT "blocks_not_self_chk" CHECK ("blocks"."blocker_id" <> "blocks"."blocked_id")
);
--> statement-breakpoint
CREATE TABLE "intents" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"territory_id" text NOT NULL,
	"mode" text NOT NULL,
	"roles_offered" text[] NOT NULL,
	"template_interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"zone_id" text NOT NULL,
	"radius_km" real NOT NULL,
	"budget_asset" text,
	"budget_amount" numeric(78, 0),
	"max_group_size" integer,
	"note" text DEFAULT '' NOT NULL,
	"parsed_by" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intents_window_chk" CHECK ("intents"."window_end" > "intents"."window_start"),
	CONSTRAINT "intents_status_chk" CHECK ("intents"."status" in ('active','withdrawn','expired'))
);
--> statement-breakpoint
CREATE TABLE "participant_roles" (
	"user_id" text NOT NULL,
	"role_slug" text NOT NULL,
	"attestation" text DEFAULT 'self' NOT NULL,
	"successes" integer DEFAULT 0 NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"last_outcome_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "participant_roles_user_id_role_slug_pk" PRIMARY KEY("user_id","role_slug")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"handle" text NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"home_zone_id" text,
	"travel_radius_km" real DEFAULT 3 NOT NULL,
	"max_risk_tier" text DEFAULT 'low' NOT NULL,
	"age_confirmed_at" timestamp with time zone,
	"onboarded_at" timestamp with time zone,
	"is_demo" boolean DEFAULT false NOT NULL,
	"demo_traits" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_handle_unique" UNIQUE("handle"),
	CONSTRAINT "profiles_risk_tier_chk" CHECK ("profiles"."max_risk_tier" in ('low','moderate','high')),
	CONSTRAINT "profiles_radius_chk" CHECK ("profiles"."travel_radius_km" > 0 and "profiles"."travel_radius_km" <= 50)
);
--> statement-breakpoint
CREATE TABLE "wallet_challenges" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"address" text NOT NULL,
	"provider" text NOT NULL,
	"chain_id" text NOT NULL,
	"nonce" text NOT NULL,
	"message" text NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "wallet_challenges_nonce_unique" UNIQUE("nonce")
);
--> statement-breakpoint
CREATE TABLE "wallet_links" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"address" text NOT NULL,
	"provider" text NOT NULL,
	"pub_key" text NOT NULL,
	"chain_id" text NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inference_records" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"candidate_id" text NOT NULL,
	"epoch" integer NOT NULL,
	"provider" text NOT NULL,
	"network" text NOT NULL,
	"allora_topic_id" integer,
	"allora_block_height" bigint,
	"status" text NOT NULL,
	"value" real,
	"naive_value" real,
	"context_pool_value" real,
	"equal_value" real,
	"confidence_interval" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"inferers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"forecasters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"secondary" jsonb DEFAULT '{"oneOutInferers":{},"oneOutForecasters":{},"oneInForecasters":{}}'::jsonb NOT NULL,
	"diagnostics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"feature_snapshot" jsonb NOT NULL,
	"record_hash" text NOT NULL,
	"signature" text,
	"signer_key_id" text,
	"is_simulated" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topic_scores" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"inference_record_id" text NOT NULL,
	"candidate_id" text NOT NULL,
	"outcome" real NOT NULL,
	"losses" jsonb NOT NULL,
	"performance_scores" jsonb NOT NULL,
	"reward_fractions" jsonb NOT NULL,
	"regrets_after" jsonb NOT NULL,
	"is_simulated" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_scores_inference_record_id_unique" UNIQUE("inference_record_id")
);
--> statement-breakpoint
CREATE TABLE "topic_workers" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"specialization" text NOT NULL,
	"description" text NOT NULL,
	"model_version" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"regret" real DEFAULT 0 NOT NULL,
	"naive_regret" real DEFAULT 0 NOT NULL,
	"mean_loss" real,
	"scored_count" integer DEFAULT 0 NOT NULL,
	"last_score" real,
	"recent_scores" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_workers_kind_chk" CHECK ("topic_workers"."kind" in ('inferer','forecaster'))
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"target" text NOT NULL,
	"unit" text NOT NULL,
	"loss" text NOT NULL,
	"truth_lag_rule" text NOT NULL,
	"context_schema" jsonb NOT NULL,
	"prohibited_inputs" jsonb NOT NULL,
	"evidence_rule" text NOT NULL,
	"decision_use" text NOT NULL,
	"params" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"network_log_loss_ema" real,
	"resolved_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "worker_context_stats" (
	"worker_id" text NOT NULL,
	"context_key" text NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	"loss_ema" real NOT NULL,
	CONSTRAINT "worker_context_stats_worker_id_context_key_pk" PRIMARY KEY("worker_id","context_key")
);
--> statement-breakpoint
CREATE TABLE "disputes" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_id" text NOT NULL,
	"outcome_id" text,
	"vault_id" text,
	"raised_by" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution_note" text,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "operations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"execution_mode" text NOT NULL,
	"status" text NOT NULL,
	"chain_id" text,
	"from_address" text,
	"target" jsonb NOT NULL,
	"asset" text NOT NULL,
	"amount" numeric(78, 0) NOT NULL,
	"memo" text DEFAULT '' NOT NULL,
	"prepared_message" jsonb,
	"tx_hash" text,
	"block_height" bigint,
	"fee_amount" numeric(78, 0),
	"error_code" text,
	"error_message" text,
	"idempotency_key" text NOT NULL,
	"verification_attempts" integer DEFAULT 0 NOT NULL,
	"submitted_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operations_amount_chk" CHECK ("operations"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "outcomes" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_id" text NOT NULL,
	"topic_id" text NOT NULL,
	"value" real NOT NULL,
	"evidence" jsonb NOT NULL,
	"evidence_hash" text NOT NULL,
	"contains_simulated_evidence" boolean NOT NULL,
	"status" text NOT NULL,
	"dispute_ends_at" timestamp with time zone NOT NULL,
	"finalized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outcomes_candidate_id_unique" UNIQUE("candidate_id")
);
--> statement-breakpoint
CREATE TABLE "simulated_accounts" (
	"user_id" text NOT NULL,
	"asset" text NOT NULL,
	"balance" numeric(78, 0) DEFAULT '0' NOT NULL,
	"last_faucet_at" timestamp with time zone,
	CONSTRAINT "simulated_accounts_user_id_asset_pk" PRIMARY KEY("user_id","asset"),
	CONSTRAINT "simulated_accounts_nonnegative_chk" CHECK ("simulated_accounts"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "topic_funding" (
	"id" text PRIMARY KEY NOT NULL,
	"topic_id" text NOT NULL,
	"operation_id" text,
	"source" text NOT NULL,
	"execution_mode" text NOT NULL,
	"amount" numeric(78, 0) NOT NULL,
	"candidate_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vault_balances" (
	"vault_id" text NOT NULL,
	"asset" text NOT NULL,
	"deposits" numeric(78, 0) DEFAULT '0' NOT NULL,
	"payouts" numeric(78, 0) DEFAULT '0' NOT NULL,
	"refunds" numeric(78, 0) DEFAULT '0' NOT NULL,
	"fees" numeric(78, 0) DEFAULT '0' NOT NULL,
	"balance" numeric(78, 0) DEFAULT '0' NOT NULL,
	CONSTRAINT "vault_balances_vault_id_asset_pk" PRIMARY KEY("vault_id","asset"),
	CONSTRAINT "vault_balances_conservation_chk" CHECK ("vault_balances"."deposits" = "vault_balances"."payouts" + "vault_balances"."refunds" + "vault_balances"."fees" + "vault_balances"."balance"),
	CONSTRAINT "vault_balances_nonnegative_chk" CHECK ("vault_balances"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "vault_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"vault_id" text NOT NULL,
	"asset" text NOT NULL,
	"kind" text NOT NULL,
	"amount" numeric(78, 0) NOT NULL,
	"party_user_id" text,
	"counterparty" text NOT NULL,
	"operation_id" text,
	"idempotency_key" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_entries_positive_chk" CHECK ("vault_entries"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "vault_transitions" (
	"id" text PRIMARY KEY NOT NULL,
	"vault_id" text NOT NULL,
	"from_state" text NOT NULL,
	"to_state" text NOT NULL,
	"predicates" jsonb NOT NULL,
	"actor" text NOT NULL,
	"actor_user_id" text,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vaults" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_id" text NOT NULL,
	"state" text NOT NULL,
	"execution_mode" text NOT NULL,
	"custody" text NOT NULL,
	"activation_threshold" real NOT NULL,
	"inference_record_id" text,
	"funding_deadline" timestamp with time zone NOT NULL,
	"submission_deadline" timestamp with time zone NOT NULL,
	"dispute_ends_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vaults_candidate_id_unique" UNIQUE("candidate_id"),
	CONSTRAINT "vaults_state_chk" CHECK ("vaults"."state" in ('created','funded','active','submitted','settled','refunded','disputed'))
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_slots" ADD CONSTRAINT "candidate_slots_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_slots" ADD CONSTRAINT "candidate_slots_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_slots" ADD CONSTRAINT "candidate_slots_role_slug_roles_slug_fk" FOREIGN KEY ("role_slug") REFERENCES "public"."roles"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_territory_id_territories_id_fk" FOREIGN KEY ("territory_id") REFERENCES "public"."territories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_proposer_user_id_user_id_fk" FOREIGN KEY ("proposer_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_logs" ADD CONSTRAINT "generation_logs_territory_id_territories_id_fk" FOREIGN KEY ("territory_id") REFERENCES "public"."territories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_logs" ADD CONSTRAINT "generation_logs_triggered_by_user_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_territory_id_territories_id_fk" FOREIGN KEY ("territory_id") REFERENCES "public"."territories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_territory_id_territories_id_fk" FOREIGN KEY ("territory_id") REFERENCES "public"."territories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_blocker_id_user_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_blocked_id_user_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_territory_id_territories_id_fk" FOREIGN KEY ("territory_id") REFERENCES "public"."territories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_roles" ADD CONSTRAINT "participant_roles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_roles" ADD CONSTRAINT "participant_roles_role_slug_roles_slug_fk" FOREIGN KEY ("role_slug") REFERENCES "public"."roles"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_home_zone_id_zones_id_fk" FOREIGN KEY ("home_zone_id") REFERENCES "public"."zones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_challenges" ADD CONSTRAINT "wallet_challenges_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_links" ADD CONSTRAINT "wallet_links_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inference_records" ADD CONSTRAINT "inference_records_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inference_records" ADD CONSTRAINT "inference_records_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_scores" ADD CONSTRAINT "topic_scores_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_scores" ADD CONSTRAINT "topic_scores_inference_record_id_inference_records_id_fk" FOREIGN KEY ("inference_record_id") REFERENCES "public"."inference_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_scores" ADD CONSTRAINT "topic_scores_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_workers" ADD CONSTRAINT "topic_workers_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_context_stats" ADD CONSTRAINT "worker_context_stats_worker_id_topic_workers_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."topic_workers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_outcome_id_outcomes_id_fk" FOREIGN KEY ("outcome_id") REFERENCES "public"."outcomes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_vault_id_vaults_id_fk" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_raised_by_user_id_fk" FOREIGN KEY ("raised_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulated_accounts" ADD CONSTRAINT "simulated_accounts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_funding" ADD CONSTRAINT "topic_funding_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_balances" ADD CONSTRAINT "vault_balances_vault_id_vaults_id_fk" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_entries" ADD CONSTRAINT "vault_entries_vault_id_vaults_id_fk" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_entries" ADD CONSTRAINT "vault_entries_party_user_id_user_id_fk" FOREIGN KEY ("party_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_transitions" ADD CONSTRAINT "vault_transitions_vault_id_vaults_id_fk" FOREIGN KEY ("vault_id") REFERENCES "public"."vaults"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_transitions" ADD CONSTRAINT "vault_transitions_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vaults" ADD CONSTRAINT "vaults_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "activity_user_idx" ON "activity_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "activity_subject_idx" ON "activity_events" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_slots_member_uq" ON "candidate_slots" USING btree ("candidate_id","user_id");--> statement-breakpoint
CREATE INDEX "candidate_slots_user_idx" ON "candidate_slots" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "candidate_slots_sim_idx" ON "candidate_slots" USING btree ("status","simulated_response_at");--> statement-breakpoint
CREATE INDEX "candidates_status_deadline_idx" ON "candidates" USING btree ("status","commitment_deadline");--> statement-breakpoint
CREATE INDEX "candidates_proposer_idx" ON "candidates" USING btree ("proposer_user_id");--> statement-breakpoint
CREATE INDEX "candidates_territory_idx" ON "candidates" USING btree ("territory_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "candidates_nonce_uq" ON "candidates" USING btree ("nonce");--> statement-breakpoint
CREATE INDEX "generation_logs_territory_idx" ON "generation_logs" USING btree ("territory_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "templates_slug_version_uq" ON "templates" USING btree ("slug","version");--> statement-breakpoint
CREATE INDEX "venues_zone_idx" ON "venues" USING btree ("zone_id");--> statement-breakpoint
CREATE UNIQUE INDEX "zones_territory_code_uq" ON "zones" USING btree ("territory_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "zones_axial_uq" ON "zones" USING btree ("territory_id","q","r");--> statement-breakpoint
CREATE INDEX "intents_pool_idx" ON "intents" USING btree ("territory_id","status","mode");--> statement-breakpoint
CREATE INDEX "intents_user_idx" ON "intents" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "participant_roles_role_idx" ON "participant_roles" USING btree ("role_slug");--> statement-breakpoint
CREATE INDEX "wallet_challenges_user_idx" ON "wallet_challenges" USING btree ("user_id","issued_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_links_active_address_uq" ON "wallet_links" USING btree ("address") WHERE "wallet_links"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "wallet_links_user_idx" ON "wallet_links" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "inference_records_candidate_idx" ON "inference_records" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "inference_records_topic_idx" ON "inference_records" USING btree ("topic_id","created_at");--> statement-breakpoint
CREATE INDEX "topic_scores_topic_idx" ON "topic_scores" USING btree ("topic_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "topic_workers_key_uq" ON "topic_workers" USING btree ("topic_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "topics_key_version_uq" ON "topics" USING btree ("key","version");--> statement-breakpoint
CREATE INDEX "disputes_candidate_idx" ON "disputes" USING btree ("candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "disputes_one_open_per_candidate_uq" ON "disputes" USING btree ("candidate_id") WHERE "disputes"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "operations_idempotency_uq" ON "operations" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "operations_tx_hash_uq" ON "operations" USING btree ("tx_hash");--> statement-breakpoint
CREATE INDEX "operations_user_idx" ON "operations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "operations_status_idx" ON "operations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "outcomes_status_idx" ON "outcomes" USING btree ("status","dispute_ends_at");--> statement-breakpoint
CREATE INDEX "topic_funding_topic_idx" ON "topic_funding" USING btree ("topic_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "vault_entries_idempotency_uq" ON "vault_entries" USING btree ("vault_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "vault_entries_vault_idx" ON "vault_entries" USING btree ("vault_id","created_at");--> statement-breakpoint
CREATE INDEX "vault_transitions_vault_idx" ON "vault_transitions" USING btree ("vault_id","created_at");--> statement-breakpoint
CREATE INDEX "vaults_state_idx" ON "vaults" USING btree ("state");