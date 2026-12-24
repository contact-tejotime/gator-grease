-- Keeps the logins that exist. The generated drop and create would fail on them.
ALTER TYPE "public"."site" RENAME VALUE 'userside' TO 'user';
