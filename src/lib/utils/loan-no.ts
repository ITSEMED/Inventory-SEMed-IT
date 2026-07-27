// loanNo format: LN-<พ.ศ.>-<running 4 digits>, e.g. LN-2569-0001

export function nextLoanNo(gregorianYear: number, lastRunning: number): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(4, "0");
  return `LN-${buddhistYear}-${running}`;
}

export function parseLoanRunning(loanNo: string, buddhistYear: number): number {
  const m = loanNo.match(/^LN-(\d{4})-(\d{4})$/);
  if (!m) return 0;
  if (Number(m[1]) !== buddhistYear) return 0;
  return Number(m[2]);
}
