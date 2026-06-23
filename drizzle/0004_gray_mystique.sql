CREATE TABLE `recall_contacts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` varchar(200) NOT NULL,
	`kind` enum('kunde','lieferant','kontakt') NOT NULL DEFAULT 'kunde',
	`company` varchar(200),
	`email` varchar(320),
	`phone` varchar(64),
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recall_contacts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `recall_tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`projectId` int,
	`sourceItemId` int,
	`title` varchar(300) NOT NULL,
	`status` enum('offen','erledigt') NOT NULL DEFAULT 'offen',
	`dueDate` varchar(20),
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recall_tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `recall_items` ADD `status` enum('inbox','filed') DEFAULT 'inbox' NOT NULL;--> statement-breakpoint
ALTER TABLE `recall_items` ADD `sourceType` enum('text','voice','file','email','photo') DEFAULT 'text' NOT NULL;--> statement-breakpoint
ALTER TABLE `recall_items` ADD `contactId` int;--> statement-breakpoint
ALTER TABLE `recall_items` ADD `fileUrl` text;--> statement-breakpoint
ALTER TABLE `recall_items` ADD `fileName` varchar(300);--> statement-breakpoint
ALTER TABLE `recall_items` ADD `fileMime` varchar(128);--> statement-breakpoint
ALTER TABLE `recall_items` ADD `fileSize` int;--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `status` enum('aktiv','anfrage','angebot','produktion','erledigt','archiviert') DEFAULT 'aktiv' NOT NULL;--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `customerContactId` int;--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `material` varchar(200);--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `process` varchar(200);--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `dueDate` varchar(20);--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `summaryCache` json;--> statement-breakpoint
ALTER TABLE `recall_projects` ADD `summaryUpdatedAt` timestamp;