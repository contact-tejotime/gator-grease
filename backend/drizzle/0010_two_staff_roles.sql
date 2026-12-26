ALTER TABLE "user_roles" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
-- Owner and office become admin. Someone with several staff roles keeps one.
DELETE FROM "user_roles" AS "extra" USING "user_roles" AS "kept"
WHERE "kept"."user_id" = "extra"."user_id"
	AND (
		("kept"."role" = 'owner' AND "extra"."role" IN ('office', 'technician'))
		OR ("kept"."role" = 'office' AND "extra"."role" = 'technician')
	);--> statement-breakpoint
UPDATE "user_roles" SET "role" = 'admin' WHERE "role" IN ('owner', 'office');--> statement-breakpoint
DROP TYPE "public"."role";--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('admin', 'technician', 'customer');--> statement-breakpoint
ALTER TABLE "user_roles" ALTER COLUMN "role" SET DATA TYPE "public"."role" USING "role"::"public"."role";
