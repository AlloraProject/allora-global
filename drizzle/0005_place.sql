ALTER TABLE "profiles" ADD COLUMN "place_lat" double precision;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "place_lon" double precision;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "place_label" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_place_chk" CHECK (
  ("place_lat" is null and "place_lon" is null and "place_label" is null)
  or (
    "place_lat" between -90 and 90
    and "place_lon" between -180 and 180
    and char_length("place_label") between 2 and 80
  )
);
