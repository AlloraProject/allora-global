CREATE TABLE "access_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"mode" text NOT NULL,
	"address" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_grants_mode_chk" CHECK ("mode" in ('mainnet', 'simulation'))
);
--> statement-breakpoint
CREATE TABLE "field_identities" (
	"id" text PRIMARY KEY NOT NULL,
	"grant_id" text NOT NULL,
	"did" text NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "field_identities_grant_id_unique" UNIQUE("grant_id"),
	CONSTRAINT "field_identities_did_unique" UNIQUE("did")
);
--> statement-breakpoint
ALTER TABLE "field_identities" ADD CONSTRAINT "field_identities_grant_id_access_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."access_grants"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "field_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"identity_id" text NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"is_simulated" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "field_credentials_simulated_chk" CHECK ("is_simulated" = true),
	CONSTRAINT "field_credentials_identity_slug_uq" UNIQUE("identity_id", "slug")
);
--> statement-breakpoint
ALTER TABLE "field_credentials" ADD CONSTRAINT "field_credentials_identity_id_field_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."field_identities"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "field_credentials_identity_idx" ON "field_credentials" USING btree ("identity_id");
