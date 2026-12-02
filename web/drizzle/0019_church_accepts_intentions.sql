ALTER TABLE "churches" ADD COLUMN "accepts_intentions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- US-014: Cerkev sv. Tomaža takes no Mass intentions (and none is published there).
UPDATE "churches" SET "accepts_intentions" = false WHERE "slug" = 'sv-tomaz';
