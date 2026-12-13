// Runs before every test file (before app modules are imported): point everything at the test database.
import "dotenv/config";

if (!process.env.TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL must be set in backend/.env for tests");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_ENABLED = "false";
process.env.MATCH_WORKER_ENABLED = "false";
process.env.AI_ENABLED = "false";
process.env.UPLOAD_DIR = "./uploads-test";
process.env.MATCH_THRESHOLD = "55";
process.env.EMAIL_ENABLED = "false"; // email tests switch it on explicitly
process.env.EMAIL_TRANSPORT = "memory";
