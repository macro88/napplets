import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const args = ["exec", "aislop", "scan", ".", "--json"];
for (const base of ["apps/*", "packages/*"]) {
  args.push("--include", base + "/**");
  for (const dir of ["dist", "dist-fixture", "node_modules", "test-results", "playwright-report"]) {
    args.push("--exclude", base + "/" + dir + "/**");
  }
}
const scan = spawnSync("pnpm", args, {
  cwd: root,
  env: { ...process.env, AISLOP_NO_TELEMETRY: "1" },
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
});
if (scan.error) throw scan.error;
if (scan.stderr) process.stderr.write(scan.stderr);
// The scanner also exits 1 for a completed report with findings or a low score.
if (![0, 1].includes(scan.status)) throw new Error("AISlop scan did not finish");
const json = scan.stdout;
const report = JSON.parse(json);
if (!report.coverage?.scoreable || !report.coverage.supportedFiles)
  throw new Error(report.error || "Empty AISlop source coverage");
if (process.argv[2]) writeFileSync(process.argv[2], json);
console.log(
  "AISlop %s · %d supported files",
  report.cliVersion,
  report.coverage.supportedFiles,
);
for (const [name, engine] of Object.entries(report.engines)) {
  console.log(
    "%s: %s",
    name,
    engine.skipped ? "skipped" : engine.issues + " findings",
  );
}
for (const row of report.diagnostics) {
  console.log(
    "%s %s:%d [%s] %s",
    row.severity,
    row.filePath,
    row.line,
    row.rule,
    row.message,
  );
}
