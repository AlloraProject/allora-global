ALTER TABLE "candidate_slots" ALTER COLUMN "acceptance_estimate" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "candidate_slots" ALTER COLUMN "reciprocal_score" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "probability" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "probability_lower" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "ci_width" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "expected_gain" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "cvar" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "score" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "propensity" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "decisions" ALTER COLUMN "exploration_draw" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "territories" ALTER COLUMN "cell_size_km" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "intents" ALTER COLUMN "radius_km" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "travel_radius_km" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "travel_radius_km" SET DEFAULT 3;--> statement-breakpoint
ALTER TABLE "inference_records" ALTER COLUMN "value" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "inference_records" ALTER COLUMN "naive_value" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "inference_records" ALTER COLUMN "context_pool_value" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "inference_records" ALTER COLUMN "equal_value" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "topic_scores" ALTER COLUMN "outcome" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "topic_workers" ALTER COLUMN "regret" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "topic_workers" ALTER COLUMN "naive_regret" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "topic_workers" ALTER COLUMN "mean_loss" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "topic_workers" ALTER COLUMN "last_score" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "network_log_loss_ema" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "worker_context_stats" ALTER COLUMN "loss_ema" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "outcomes" ALTER COLUMN "value" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "vaults" ALTER COLUMN "activation_threshold" SET DATA TYPE double precision;