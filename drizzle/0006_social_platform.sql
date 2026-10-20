ALTER TABLE "profiles" ADD COLUMN "headline" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "pronouns" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "interests" text[] DEFAULT '{}'::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "languages" text[] DEFAULT '{}'::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "links" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "banner_key" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "phone" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "phone_verified_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "privacy" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "notify" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "is_showcase" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "xp" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "foresight" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "last_active_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX "profiles_xp_idx" ON "profiles" USING btree ("xp");
--> statement-breakpoint
CREATE INDEX "profiles_foresight_idx" ON "profiles" USING btree ("foresight");
--> statement-breakpoint
ALTER TABLE "field_people" ADD COLUMN "user_id" text;
--> statement-breakpoint
ALTER TABLE "field_people" ADD CONSTRAINT "field_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "field_people_user_uq" ON "field_people" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "media" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"kind" text NOT NULL,
	"mime" text NOT NULL,
	"data" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_kind_chk" CHECK ("kind" in ('avatar', 'banner', 'cover')),
	CONSTRAINT "media_mime_chk" CHECK ("mime" in ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "media_bytes_chk" CHECK ("bytes" > 0 and "bytes" <= 1500000)
);
--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "media_owner_idx" ON "media" USING btree ("owner_id","created_at");
--> statement-breakpoint
CREATE TABLE "follows" (
	"follower_id" text NOT NULL,
	"followee_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follows_follower_id_followee_id_pk" PRIMARY KEY("follower_id","followee_id"),
	CONSTRAINT "follows_not_self_chk" CHECK ("follower_id" <> "followee_id")
);
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_follower_id_user_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_followee_id_user_id_fk" FOREIGN KEY ("followee_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "follows_followee_idx" ON "follows" USING btree ("followee_id","created_at");
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"tagline" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"mode" text NOT NULL,
	"interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"join_policy" text DEFAULT 'open' NOT NULL,
	"banner_key" text,
	"avatar_key" text,
	"city" text,
	"state" text,
	"lat" double precision,
	"lon" double precision,
	"owner_id" text NOT NULL,
	"member_count" integer DEFAULT 0 NOT NULL,
	"is_showcase" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "groups_slug_unique" UNIQUE("slug"),
	CONSTRAINT "groups_visibility_chk" CHECK ("visibility" in ('public', 'private')),
	CONSTRAINT "groups_join_chk" CHECK ("join_policy" in ('open', 'request')),
	CONSTRAINT "groups_mode_chk" CHECK ("mode" in ('work', 'play', 'learn', 'social', 'build')),
	CONSTRAINT "groups_name_chk" CHECK (char_length("name") between 3 and 60)
);
--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "groups_state_idx" ON "groups" USING btree ("state");
--> statement-breakpoint
CREATE INDEX "groups_members_idx" ON "groups" USING btree ("member_count");
--> statement-breakpoint
CREATE TABLE "group_members" (
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_members_group_id_user_id_pk" PRIMARY KEY("group_id","user_id"),
	CONSTRAINT "group_members_role_chk" CHECK ("role" in ('owner', 'admin', 'member')),
	CONSTRAINT "group_members_status_chk" CHECK ("status" in ('active', 'pending'))
);
--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "group_members_user_idx" ON "group_members" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "meetups" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"mode" text NOT NULL,
	"interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"cover_key" text,
	"host_id" text NOT NULL,
	"group_id" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"rsvp_deadline" timestamp with time zone NOT NULL,
	"place_label" text NOT NULL,
	"city" text,
	"state" text,
	"lat" double precision,
	"lon" double precision,
	"address" text,
	"online_url" text,
	"capacity" integer NOT NULL,
	"min_going" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"happened" boolean,
	"resolved_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"going_count" integer DEFAULT 0 NOT NULL,
	"maybe_count" integer DEFAULT 0 NOT NULL,
	"call_count" integer DEFAULT 0 NOT NULL,
	"chance" double precision DEFAULT 0.5 NOT NULL,
	"chance_low" double precision DEFAULT 0.3 NOT NULL,
	"chance_high" double precision DEFAULT 0.7 NOT NULL,
	"forecast" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"forecast_at" timestamp with time zone,
	"is_showcase" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meetups_status_chk" CHECK ("status" in ('open', 'happening', 'not_enough', 'cancelled', 'completed')),
	CONSTRAINT "meetups_mode_chk" CHECK ("mode" in ('work', 'play', 'learn', 'social', 'build')),
	CONSTRAINT "meetups_size_chk" CHECK ("capacity" between 2 and 500 and "min_going" between 2 and "capacity"),
	CONSTRAINT "meetups_schedule_chk" CHECK ("ends_at" > "starts_at" and "rsvp_deadline" <= "starts_at"),
	CONSTRAINT "meetups_title_chk" CHECK (char_length("title") between 3 and 100)
);
--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_host_id_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "meetups_status_deadline_idx" ON "meetups" USING btree ("status","rsvp_deadline");
--> statement-breakpoint
CREATE INDEX "meetups_starts_idx" ON "meetups" USING btree ("starts_at");
--> statement-breakpoint
CREATE INDEX "meetups_group_idx" ON "meetups" USING btree ("group_id","starts_at");
--> statement-breakpoint
CREATE INDEX "meetups_host_idx" ON "meetups" USING btree ("host_id","starts_at");
--> statement-breakpoint
CREATE TABLE "meetup_rsvps" (
	"meetup_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meetup_rsvps_meetup_id_user_id_pk" PRIMARY KEY("meetup_id","user_id"),
	CONSTRAINT "meetup_rsvps_status_chk" CHECK ("status" in ('going', 'maybe', 'declined'))
);
--> statement-breakpoint
ALTER TABLE "meetup_rsvps" ADD CONSTRAINT "meetup_rsvps_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meetup_rsvps" ADD CONSTRAINT "meetup_rsvps_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "meetup_rsvps_user_idx" ON "meetup_rsvps" USING btree ("user_id","status");
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" text PRIMARY KEY NOT NULL,
	"meetup_id" text NOT NULL,
	"user_id" text NOT NULL,
	"probability" double precision NOT NULL,
	"network" double precision NOT NULL,
	"points" integer,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calls_member_uq" UNIQUE("meetup_id","user_id"),
	CONSTRAINT "calls_probability_chk" CHECK ("probability" between 0.01 and 0.99 and "network" between 0 and 1)
);
--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "calls_user_idx" ON "calls" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE TABLE "discussions" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text,
	"meetup_id" text,
	"author_id" text NOT NULL,
	"kind" text DEFAULT 'discussion' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"reply_count" integer DEFAULT 0 NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussions_kind_chk" CHECK ("kind" in ('discussion', 'question', 'announcement')),
	CONSTRAINT "discussions_title_chk" CHECK (char_length("title") between 3 and 140),
	CONSTRAINT "discussions_body_chk" CHECK (char_length("body") between 1 and 5000)
);
--> statement-breakpoint
ALTER TABLE "discussions" ADD CONSTRAINT "discussions_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussions" ADD CONSTRAINT "discussions_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussions" ADD CONSTRAINT "discussions_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "discussions_group_idx" ON "discussions" USING btree ("group_id","last_activity_at");
--> statement-breakpoint
CREATE INDEX "discussions_meetup_idx" ON "discussions" USING btree ("meetup_id","last_activity_at");
--> statement-breakpoint
CREATE TABLE "discussion_replies" (
	"id" text PRIMARY KEY NOT NULL,
	"discussion_id" text NOT NULL,
	"author_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_replies_body_chk" CHECK (char_length("body") between 1 and 3000)
);
--> statement-breakpoint
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_discussion_id_discussions_id_fk" FOREIGN KEY ("discussion_id") REFERENCES "public"."discussions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "discussion_replies_discussion_idx" ON "discussion_replies" USING btree ("discussion_id","created_at");
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" text PRIMARY KEY NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"mode" text NOT NULL,
	"interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"when_text" text DEFAULT '' NOT NULL,
	"place_label" text DEFAULT '' NOT NULL,
	"city" text,
	"state" text,
	"price" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"meetup_id" text,
	"conversation_id" text,
	"response_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "offers_kind_chk" CHECK ("kind" in ('offer', 'request')),
	CONSTRAINT "offers_status_chk" CHECK ("status" in ('open', 'accepted', 'declined', 'withdrawn', 'closed')),
	CONSTRAINT "offers_mode_chk" CHECK ("mode" in ('work', 'play', 'learn', 'social', 'build')),
	CONSTRAINT "offers_title_chk" CHECK (char_length("title") between 3 and 100),
	CONSTRAINT "offers_not_self_chk" CHECK ("to_user_id" is null or "from_user_id" <> "to_user_id")
);
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_to_user_id_user_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "offers_to_idx" ON "offers" USING btree ("to_user_id","status","created_at");
--> statement-breakpoint
CREATE INDEX "offers_from_idx" ON "offers" USING btree ("from_user_id","created_at");
--> statement-breakpoint
CREATE INDEX "offers_board_idx" ON "offers" USING btree ("status","created_at");
--> statement-breakpoint
CREATE TABLE "xp_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"reason" text NOT NULL,
	"subject_id" text NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "xp_events_once_uq" UNIQUE("user_id","reason","subject_id")
);
--> statement-breakpoint
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "xp_events_user_idx" ON "xp_events" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE INDEX "xp_events_created_idx" ON "xp_events" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE "user_badges" (
	"user_id" text NOT NULL,
	"badge" text NOT NULL,
	"awarded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_badges_user_id_badge_pk" PRIMARY KEY("user_id","badge")
);
--> statement-breakpoint
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"actor_id" text,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"href" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE TABLE "phone_codes" (
	"user_id" text PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "phone_codes" ADD CONSTRAINT "phone_codes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
