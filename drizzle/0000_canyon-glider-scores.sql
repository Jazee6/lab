CREATE TABLE `canyon_glider_scores` (
	`day` text NOT NULL,
	`player` text NOT NULL,
	`callsign_first` integer NOT NULL,
	`callsign_second` integer NOT NULL,
	`score` integer NOT NULL,
	`distance` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`day`, `player`)
);
--> statement-breakpoint
CREATE INDEX `canyon_glider_scores_rank` ON `canyon_glider_scores` (`day`,`score`);