// contractNo format: CT-<พ.ศ.>-<running 4 digits>, e.g. CT-2569-0001

export function nextContractNo(gregorianYear: number, lastRunning: number): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(4, "0");
  return `CT-${buddhistYear}-${running}`;
}

export function parseContractRunning(contractNo: string, buddhistYear: number): number {
  const m = contractNo.match(/^CT-(\d{4})-(\d{4})$/);
  if (!m) return 0;
  if (Number(m[1]) !== buddhistYear) return 0;
  return Number(m[2]);
}
