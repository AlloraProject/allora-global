ALTER TABLE "profiles" ADD COLUMN "avatar_key" text;
--> statement-breakpoint
CREATE TABLE "field_people" (
	"id" text PRIMARY KEY NOT NULL,
	"handle" text NOT NULL,
	"name" text NOT NULL,
	"portrait" text NOT NULL,
	"bio" text NOT NULL,
	"skill" text NOT NULL,
	"level" integer NOT NULL,
	"score" integer NOT NULL,
	"badges" jsonb NOT NULL,
	"state_name" text NOT NULL,
	"city" text NOT NULL,
	"lon" double precision NOT NULL,
	"lat" double precision NOT NULL,
	"motion" text,
	"speed_mps" double precision,
	"path" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "field_people_handle_unique" UNIQUE("handle"),
	CONSTRAINT "field_people_motion_chk" CHECK ("motion" is null or "motion" in ('walk', 'cycle', 'drive')),
	CONSTRAINT "field_people_route_chk" CHECK (("motion" is null and "speed_mps" is null and "path" is null) or ("motion" is not null and "speed_mps" > 0 and "speed_mps" < 40 and jsonb_typeof("path") = 'array'))
);
--> statement-breakpoint
CREATE INDEX "field_people_bbox_idx" ON "field_people" USING btree ("lat", "lon");
--> statement-breakpoint
CREATE INDEX "field_people_state_idx" ON "field_people" USING btree ("state_name");
--> statement-breakpoint
ALTER TABLE "community_posts" ALTER COLUMN "user_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "community_posts" ADD COLUMN "field_person_id" text;
--> statement-breakpoint
ALTER TABLE "community_posts" ADD COLUMN "city" text;
--> statement-breakpoint
ALTER TABLE "community_posts" ADD COLUMN "like_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "community_posts" ADD COLUMN "comment_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "community_posts" DROP CONSTRAINT "community_posts_body_chk";
--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_body_chk" CHECK (char_length("body") between 1 and 2000);
--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_counts_chk" CHECK ("like_count" >= 0 and "comment_count" >= 0);
--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_author_chk" CHECK (("user_id" is not null and "field_person_id" is null) or ("user_id" is null and "field_person_id" is not null));
--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_field_person_id_field_people_id_fk" FOREIGN KEY ("field_person_id") REFERENCES "public"."field_people"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "community_posts_field_person_idx" ON "community_posts" USING btree ("field_person_id");
--> statement-breakpoint
CREATE TABLE "post_likes" (
	"post_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_likes_post_id_user_id_pk" PRIMARY KEY("post_id", "user_id")
);
--> statement-breakpoint
ALTER TABLE "post_likes" ADD CONSTRAINT "post_likes_post_id_community_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."community_posts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "post_likes" ADD CONSTRAINT "post_likes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "post_likes_user_idx" ON "post_likes" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "post_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"user_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_comments_body_chk" CHECK (char_length("body") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_post_id_community_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."community_posts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "post_comments_post_idx" ON "post_comments" USING btree ("post_id", "created_at");
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"pair_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_pair_key_unique" UNIQUE("pair_key")
);
--> statement-breakpoint
CREATE TABLE "conversation_members" (
	"conversation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"last_read_at" timestamp with time zone,
	CONSTRAINT "conversation_members_conversation_id_user_id_pk" PRIMARY KEY("conversation_id", "user_id")
);
--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "conversation_members_user_idx" ON "conversation_members" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"sender_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_body_chk" CHECK (char_length("body") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_user_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "messages_conversation_created_idx" ON "messages" USING btree ("conversation_id", "created_at");
