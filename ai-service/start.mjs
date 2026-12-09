// Starts the local AI service from its virtualenv (cross-platform). Used by `npm run ai` at the repo root.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const python = path.join(dir, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
if (!existsSync(python)) {
  console.error(`[ai] ${python} not found – create the virtualenv first (see ai-service/README.md).`);
  process.exit(1);
}
const port = process.env.FINDIT_AI_PORT ?? "8001";
const child = spawn(python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", port], { cwd: dir, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));
