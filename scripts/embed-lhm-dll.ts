// Regenerates the AGENT_LHM_DLL_BASE64 constant in agent-lhm-dll.generated.ts from the vendor DLL.
// Run after replacing src/lib/agent-computers/vendor/LibreHardwareMonitorLib.dll with a newer
// release: `tsx scripts/embed-lhm-dll.ts`
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const dllPath = path.join(repoRoot, "src/lib/agent-computers/vendor/LibreHardwareMonitorLib.dll");
// wayfinder ticket #4 (2569-09-06): moved the constant out of agent-script-template.ts into its own
// file so that 1.7MB base64 blob stops making the main logic file slow to open/type-check.
const tsPath = path.join(repoRoot, "src/lib/agent-computers/agent-lhm-dll.generated.ts");

const b64 = fs.readFileSync(dllPath).toString("base64");

const src = fs.readFileSync(tsPath, "utf8");
const re = /export const AGENT_LHM_DLL_BASE64 = "[^"]*";/;
if (!re.test(src)) {
  throw new Error("AGENT_LHM_DLL_BASE64 constant not found - has agent-lhm-dll.generated.ts changed shape?");
}
fs.writeFileSync(tsPath, src.replace(re, `export const AGENT_LHM_DLL_BASE64 = "${b64}";`));
console.log(`wrote ${b64.length} base64 chars into ${tsPath}`);
