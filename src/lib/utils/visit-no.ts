// visitNo format: MV-<พ.ศ.>-<running 4 digits>, e.g. MV-2569-0001

export function nextVisitNo(gregorianYear: number, lastRunning: number): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(4, "0");
  return `MV-${buddhistYear}-${running}`;
}

export function parseVisitRunning(visitNo: string, buddhistYear: number): number {
  const m = visitNo.match(/^MV-(\d{4})-(\d{4})$/);
  if (!m) return 0;
  if (Number(m[1]) !== buddhistYear) return 0;
  return Number(m[2]);
}
