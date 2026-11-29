ALTER TABLE `reception_outbox` ADD `attempted_at` integer;--> statement-breakpoint
UPDATE `reception_outbox`
SET `attempted_at` = `created_at` + 86400000
WHERE `status` <> 'pending';--> statement-breakpoint
CREATE INDEX `reception_outbox_attempts` ON `reception_outbox` (`organization_id`,`attempted_at`);
