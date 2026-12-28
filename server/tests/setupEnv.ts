import "dotenv/config";

// Point the app at the test database before any app module is imported.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
