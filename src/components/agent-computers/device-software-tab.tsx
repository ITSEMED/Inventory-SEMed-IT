"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";

type SoftwareRow = {
  id: number;
  name: string;
  version: string | null;
  publisher: string | null;
  installDate: string | null;
  isBlacklisted: boolean;
  matchedTerm: string | null;
};

type PatchRow = {
  id: number;
  kb: string;
  description: string | null;
  installedOn: Date | null;
};

export function DeviceSoftwareTab({ software, patches }: { software: SoftwareRow[]; patches: PatchRow[] }) {
  const [softwareQuery, setSoftwareQuery] = useState("");
  const [patchQuery, setPatchQuery] = useState("");

  const filteredSoftware = useMemo(() => {
    const q = softwareQuery.trim().toLowerCase();
    if (!q) return software;
    return software.filter((s) =>
      s.name.toLowerCase().includes(q) || (s.publisher ?? "").toLowerCase().includes(q)
    );
  }, [software, softwareQuery]);

  const filteredPatches = useMemo(() => {
    const q = patchQuery.trim().toLowerCase();
    if (!q) return patches;
    return patches.filter((p) =>
      p.kb.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q)
    );
  }, [patches, patchQuery]);

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-sm">ซอฟต์แวร์ที่ติดตั้ง ({filteredSoftware.length}/{software.length})</CardTitle>
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={softwareQuery}
              onChange={(e) => setSoftwareQuery(e.target.value)}
              placeholder="ค้นหาชื่อ/ผู้พัฒนา"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent>
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                <tr className="text-left">
                  <th className="py-1.5 pr-2">ชื่อ</th>
                  <th className="py-1.5 pr-2">เวอร์ชัน</th>
                  <th className="py-1.5 pr-2">ผู้พัฒนา</th>
                  <th className="py-1.5">วันที่ติดตั้ง</th>
                </tr>
              </thead>
              <tbody>
                {filteredSoftware.map((s) => (
                  <tr key={s.id} className={s.isBlacklisted ? "bg-destructive/5" : ""}>
                    <td className="py-1.5 pr-2">
                      <span title={s.isBlacklisted ? `ตรงกับคำต้องสงสัย: ${s.matchedTerm}` : undefined}>{s.name}</span>
                      {s.isBlacklisted && <Badge variant="destructive" className="ml-1.5">ต้องสงสัย</Badge>}
                    </td>
                    <td className="py-1.5 pr-2 text-muted-foreground">{s.version ?? "-"}</td>
                    <td className="py-1.5 pr-2 text-muted-foreground">{s.publisher ?? "-"}</td>
                    <td className="py-1.5 text-muted-foreground">{s.installDate ?? "-"}</td>
                  </tr>
                ))}
                {software.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-muted-foreground">ยังไม่มีข้อมูลซอฟต์แวร์ — รอ full scan ครั้งแรก</td></tr>
                )}
                {software.length > 0 && filteredSoftware.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-muted-foreground">ไม่พบซอฟต์แวร์ที่ตรงกับ &quot;{softwareQuery}&quot;</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-sm">Windows Update ({filteredPatches.length}/{patches.length} KB)</CardTitle>
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={patchQuery}
              onChange={(e) => setPatchQuery(e.target.value)}
              placeholder="ค้นหา KB/คำอธิบาย"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent>
          <div className="max-h-72 overflow-auto">
            <table className="w-full min-w-[360px] text-sm">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                <tr className="text-left"><th className="py-1.5 pr-2">KB</th><th className="py-1.5 pr-2">คำอธิบาย</th><th className="py-1.5">วันที่ติดตั้ง</th></tr>
              </thead>
              <tbody>
                {filteredPatches.map((p) => (
                  <tr key={p.id}>
                    <td className="py-1.5 pr-2 font-medium">{p.kb}</td>
                    <td className="py-1.5 pr-2 text-muted-foreground">{p.description ?? "-"}</td>
                    <td className="py-1.5 text-muted-foreground">{formatDateTime(p.installedOn)}</td>
                  </tr>
                ))}
                {patches.length === 0 && (
                  <tr><td colSpan={3} className="py-4 text-center text-muted-foreground">ยังไม่มีข้อมูล Windows Update</td></tr>
                )}
                {patches.length > 0 && filteredPatches.length === 0 && (
                  <tr><td colSpan={3} className="py-4 text-center text-muted-foreground">ไม่พบรายการที่ตรงกับ &quot;{patchQuery}&quot;</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
