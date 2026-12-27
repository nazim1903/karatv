// Puts KaraTV on the home server (the iPhone copy + the shared watch history) (ssh host "homeserver", folder ~/karatv-web) and
// restarts it. Build first: npm run build:web
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: "inherit" });
run("ssh", ["homeserver", "mkdir -p ~/karatv-web/data && rm -rf ~/karatv-web/www.new"]);
run("scp", ["-q", "-r", "dist-web/client", "homeserver:karatv-web/www.new"]);
run("scp", ["-q", "web/server.mjs", "web/compose.yaml", "homeserver:karatv-web/"]);
run("ssh", ["homeserver", "cd ~/karatv-web && rm -rf www.old && (mv www www.old 2>/dev/null; true) && mv www.new www && rm -rf www.old && docker compose up -d --force-recreate"]);
console.log("KaraTV on the home server: http://192.168.4.24:3010");
