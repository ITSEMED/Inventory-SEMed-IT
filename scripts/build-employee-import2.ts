import fs from "fs";

const SCRATCH = "C:\\Users\\IT\\AppData\\Local\\Temp\\claude\\c--Users-IT-Documents-GitHub-Inventory-SEMed-IT\\2efab438-a770-4624-852c-04c3253548e0\\scratchpad\\";

const full = JSON.parse(fs.readFileSync(SCRATCH + "full_data.json", "utf-8"));
const currentEmployees = JSON.parse(fs.readFileSync(SCRATCH + "current_employees.json", "utf-8"));
const hrRows = full.hr_rows.filter((h: any) => !h.resigned);
const m365Person = full.m365_person;

const norm = (s: string | null | undefined) => (s || "").replace(/\s+/g, "").trim().toLowerCase();
const emailLocal = (e: string | null | undefined) => (e || "").split("@")[0].toLowerCase();

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
  }
  return dp[m][n];
}

const m365ByName = new Map<string, any[]>();
for (const p of m365Person) {
  const key = norm(p.baseName);
  if (!m365ByName.has(key)) m365ByName.set(key, []);
  m365ByName.get(key)!.push(p);
}
function parseInvName(n: string) {
  const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(n || "");
  if (m) return { base: m[1].trim(), hint: m[2].trim() };
  return { base: (n || "").trim(), hint: null as string | null };
}
const invByBase = new Map<string, any[]>();
const invByEmailLocal = new Map<string, any>();
for (const e of currentEmployees) {
  const { base } = parseInvName(e.fullName);
  const key = norm(base);
  if (!invByBase.has(key)) invByBase.set(key, []);
  invByBase.get(key)!.push(e);
  if (e.email) invByEmailLocal.set(emailLocal(e.email), e);
}

const matched: any[] = [];
const fuzzyReview: any[] = [];
const noInvMatch: any[] = [];
const ambiguous: any[] = [];
const usedInvIds = new Set<number>();

for (const h of hrRows) {
  const fullNoTitle = h.fullNameNoTitle;
  const nickname = h.nickname;
  const m365Cands = m365ByName.get(norm(fullNoTitle)) || [];
  const m365 = m365Cands.length === 1 ? m365Cands[0] : null;

  let inv: any = null;
  let method = "";

  // 1) exact full name
  let cands = (invByBase.get(norm(fullNoTitle)) || []).filter((e) => !usedInvIds.has(e.id));
  if (cands.length === 1) { inv = cands[0]; method = "fullname"; }

  // 2) email cross-ref: inventory row's own email local-part vs M365 upn local-part
  if (!inv && m365) {
    const wantLocal = emailLocal(m365.upn);
    const byEmail = invByEmailLocal.get(wantLocal);
    if (byEmail && !usedInvIds.has(byEmail.id)) { inv = byEmail; method = "email"; }
  }

  // 3) nickname (+dept disambiguation)
  if (!inv && nickname) {
    let nc = (invByBase.get(norm(nickname)) || []).filter((e) => !usedInvIds.has(e.id));
    if (nc.length > 1) {
      const byDept = nc.filter((e: any) => {
        const invDept = (e.department?.name || "").trim();
        const hrDept = (h.dept || "").trim();
        return invDept && hrDept && (invDept === hrDept || hrDept.includes(invDept) || invDept.includes(hrDept));
      });
      if (byDept.length === 1) nc = byDept;
    }
    if (nc.length === 1) { inv = nc[0]; method = nc.length === 1 ? "nickname" : "nickname-ambiguous"; }
    else if (nc.length > 1) {
      ambiguous.push({ hrName: fullNoTitle, nickname, dept: h.dept, candidates: nc.map((e: any) => ({ id: e.id, name: e.fullName, dept: e.department?.name })) });
      continue;
    }
  }

  if (inv) {
    usedInvIds.add(inv.id);
    matched.push({
      hrName: fullNoTitle, hrNickname: nickname, hrCode: h.employeeCode, hrDept: h.dept,
      invId: inv.id, invName: inv.fullName, invUpdatedAt: inv.updatedAt, invHadEmail: inv.email,
      email: m365?.upn ?? inv.email ?? null, m365Plan: m365?.m365Plan ?? null,
      matchMethod: method,
    });
    continue;
  }

  // 4) fuzzy full-name match among remaining "real name" inventory rows (has a space = looks like a full name)
  const invFullNameRows = currentEmployees.filter((e: any) => !usedInvIds.has(e.id) && /\s/.test(parseInvName(e.fullName).base) && parseInvName(e.fullName).base.length > 4);
  let best: any = null, bestDist = 99;
  for (const e of invFullNameRows) {
    const d = levenshtein(norm(fullNoTitle), norm(parseInvName(e.fullName).base));
    if (d < bestDist) { bestDist = d; best = e; }
  }
  if (best && bestDist <= 3) {
    fuzzyReview.push({
      hrName: fullNoTitle, hrNickname: nickname, hrCode: h.employeeCode, hrDept: h.dept,
      invId: best.id, invName: best.fullName, editDistance: bestDist,
      email: m365?.upn ?? null, m365Plan: m365?.m365Plan ?? null,
    });
    continue;
  }

  noInvMatch.push({
    hrName: fullNoTitle, hrNickname: nickname, hrCode: h.employeeCode, hrDept: h.dept,
    email: m365?.upn ?? null, m365Plan: m365?.m365Plan ?? null,
  });
}

fs.writeFileSync(SCRATCH + "import_matched2.json", JSON.stringify(matched, null, 1), "utf-8");
fs.writeFileSync(SCRATCH + "import_fuzzy_review.json", JSON.stringify(fuzzyReview, null, 1), "utf-8");
fs.writeFileSync(SCRATCH + "import_no_inv_match2.json", JSON.stringify(noInvMatch, null, 1), "utf-8");
fs.writeFileSync(SCRATCH + "import_ambiguous2.json", JSON.stringify(ambiguous, null, 1), "utf-8");

console.log("active HR rows:", hrRows.length);
console.log("matched (fullname/email/nickname):", matched.length);
console.log("  by method:", matched.reduce((acc: any, r) => { acc[r.matchMethod] = (acc[r.matchMethod]||0)+1; return acc; }, {}));
console.log("fuzzy review (editDist<=3, need human confirm):", fuzzyReview.length);
console.log("no inventory match at all:", noInvMatch.length);
console.log("ambiguous:", ambiguous.length);
