-- Runs once, when the database volume is first created.
-- A separate database for the automated tests, so they never touch dev data.
CREATE DATABASE shop_test OWNER shop;
