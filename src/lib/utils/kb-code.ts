// articleCode format: KB-<พ.ศ.>-<running 5 digits>, e.g. KB-2569-00015

export function nextKbArticleCode(gregorianYear: number, lastRunning: number): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(5, "0");
  return `KB-${buddhistYear}-${running}`;
}

export function parseKbArticleRunning(articleCode: string, buddhistYear: number): number {
  const m = articleCode.match(/^KB-(\d{4})-(\d{5})$/);
  if (!m) return 0;
  if (Number(m[1]) !== buddhistYear) return 0;
  return Number(m[2]);
}
