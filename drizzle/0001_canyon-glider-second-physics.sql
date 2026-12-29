-- The physics and the Canyons changed, so Flights flown before can't be compared with new ones.
-- Only boards that still take Flights start over; a board stays open ten minutes past midnight UTC.
DELETE FROM `canyon_glider_scores` WHERE `day` >= date('now', '-10 minutes');
