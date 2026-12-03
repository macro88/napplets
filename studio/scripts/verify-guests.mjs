import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const apps = path.join(root, "apps");
let count = 0;
function run(args) {
  const result = spawnSync("pnpm", args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

for (const entry of readdirSync(apps, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const guest = path.join(apps, entry.name);
  if (!readdirSync(guest).includes("package.json")) continue; // Understand can create a brief first.
  const pkg = JSON.parse(
    readFileSync(path.join(guest, "package.json"), "utf8"),
  );
  console.log("Verifying guest:", entry.name);
  if (!readFileSync(path.join(guest, "README.md"), "utf8").trim()) {
    throw new Error(entry.name + " needs a guest README");
  }
  if (!pkg.scripts?.verify)
    throw new Error(
      entry.name + " needs a verify script that builds dist/index.html",
    );
  run(["--dir", guest, "run", "verify"]);
  const dist = path.join(guest, "dist");
  if (!statSync(path.join(dist, "index.html")).isFile())
    throw new Error("Missing guest HTML: " + guest);
  run(["exec", "napplet-conformance", dist]);
  if (
    [pkg.dependencies, pkg.peerDependencies, pkg.devDependencies].some(
      (deps) => deps?.react,
    )
  ) {
    if (
      !pkg.scripts["quality:react"] ||
      !pkg.devDependencies?.["react-doctor"]
    ) {
      throw new Error(
        entry.name +
          " uses React. Pin react-doctor locally and provide a quality:react script.",
      );
    }
    run(["--dir", guest, "run", "quality:react"]);
  }
  count++;
}
if (!count) throw new Error("No guest packages found");
