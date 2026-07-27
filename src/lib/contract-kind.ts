export type ContractKind = "isp" | "ma" | "lease" | "support" | "other";

export const CONTRACT_KIND_LABEL: Record<ContractKind, string> = {
  isp: "ISP / อินเทอร์เน็ต",
  ma: "MA / บำรุงรักษา",
  lease: "เช่าเครื่อง",
  support: "ซัพพอร์ตซอฟต์แวร์",
  other: "อื่นๆ",
};
