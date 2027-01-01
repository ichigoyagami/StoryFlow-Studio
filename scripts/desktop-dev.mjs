import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const electronCommand = process.platform === "win32" ? "node_modules\\.bin\\electron.cmd" : "node_modules/.bin/electron";
const web = spawn(npmCommand, ["run", "dev", "--", "--host", "127.0.0.1"], { stdio: "inherit", shell: false });

let ready = false;
for (let attempt = 0; attempt < 80; attempt += 1) {
  try {
    const response = await fetch("http://127.0.0.1:3000");
    if (response.ok) { ready = true; break; }
  } catch { /* keep waiting */ }
  await delay(250);
}

if (!ready) {
  web.kill();
  throw new Error("The StoryFlow development server did not start.");
}

process.env.STORYFLOW_DEV_URL = "http://127.0.0.1:3000";
const desktop = spawn(electronCommand, ["."], { stdio: "inherit", shell: false, env: process.env });
desktop.on("exit", (code) => {
  web.kill();
  process.exit(code ?? 0);
});
