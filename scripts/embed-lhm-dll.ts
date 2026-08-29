// Regenerates the AGENT_LHM_DLL_BASE64 constant in agent-script-template.ts from the vendor DLL.
// Run after replacing src/lib/agent-computers/vendor/LibreHardwareMonitorLib.dll with a newer
// release: `tsx scripts/embed-lhm-dll.ts`
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const dllPath = path.join(repoRoot, "src/lib/agent-computers/vendor/LibreHardwareMonitorLib.dll");
const tsPath = path.join(repoRoot, "src/lib/agent-computers/agent-script-template.ts");

const b64 = fs.readFileSync(dllPath).toString("base64");

const src = fs.readFileSync(tsPath, "utf8");
const re = /const AGENT_LHM_DLL_BASE64 = "[^"]*";/;
if (!re.test(src)) {
  throw new Error("AGENT_LHM_DLL_BASE64 constant not found - has agent-script-template.ts changed shape?");
}
fs.writeFileSync(tsPath, src.replace(re, `const AGENT_LHM_DLL_BASE64 = "${b64}";`));
console.log(`wrote ${b64.length} base64 chars into ${tsPath}`);
