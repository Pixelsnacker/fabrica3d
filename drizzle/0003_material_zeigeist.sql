CREATE TABLE `recall_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`projectId` int,
	`type` enum('note','lesson','material','supplier','printjob') NOT NULL DEFAULT 'note',
	`title` varchar(300),
	`content` text NOT NULL,
	`summary` text,
	`tags` json,
	`meta` json,
	`embedding` json,
	`embeddingModel` varchar(64),
	`pinned` boolean NOT NULL DEFAULT false,
	`archivedAt` timestamp,
	`lastSurfacedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recall_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `recall_projects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` varchar(200) NOT NULL,
	`description` text,
	`color` varchar(20),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recall_projects_id` PRIMARY KEY(`id`)
);
