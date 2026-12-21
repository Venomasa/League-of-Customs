// League of Customs test runner (no dependencies): node tests/run.js
// 1) syntax-checks every frontend script, 2) runs the unit tests in this folder.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
let failed = 0;

for (const f of fs.readdirSync(path.join(root, "src", "js")).filter((f) => f.endsWith(".js"))) {
  try {
    execFileSync(process.execPath, ["--check", path.join(root, "src", "js", f)], { stdio: "pipe" });
  } catch (e) {
    failed++;
    console.error(`syntax error in src/js/${f}\n${e.stderr}`);
  }
}
console.log("syntax check: done");

for (const f of fs.readdirSync(__dirname).filter((f) => /^test_.*\.m?js$/.test(f)).sort()) {
  try {
    process.stdout.write(execFileSync(process.execPath, [path.join(__dirname, f)], { stdio: "pipe" }));
  } catch (e) {
    failed++;
    console.error(`FAILED ${f}\n${e.stdout || ""}${e.stderr || ""}`);
  }
}

if (failed) {
  console.error(`${failed} failure(s)`);
  process.exit(1);
}
console.log("all tests passed");
