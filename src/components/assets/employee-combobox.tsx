"use client";

import { useState, useEffect, useRef } from "react";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import { cn, employeeDisplayName } from "@/lib/utils";
import { searchEmployees } from "@/lib/actions/lookups";

export type Emp = { id: number | null; fullName: string; nickname?: string | null; department: string | null; custom?: boolean };

export function EmployeeCombobox({
  value,
  onChange,
  placeholder = "เลือกผู้เบิก...",
  allowCustom = true,
  search = searchEmployees,
}: {
  value: Emp | null;
  onChange: (emp: Emp | null) => void;
  placeholder?: string;
  allowCustom?: boolean;
  search?: (query: string) => Promise<Emp[]>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Emp[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    const t = setTimeout(async () => {
      try {
        const r = await search(query);
        if (active) setResults(r);
      } catch {
        // อย่าค้างที่ "กำลังค้นหา" ถ้า action ล้ม (สิทธิ์/เซิร์ฟเวอร์ค้าง) — โชว์ปุ่มลองใหม่แทน
        if (active) { setResults([]); setFailed(true); }
      } finally {
        if (active) setLoading(false);
      }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open, search]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border sm:h-9 border-border bg-card/60 px-3 text-sm text-foreground shadow-sm backdrop-blur-sm transition-all hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
      >
        <span className={cn("min-w-0 truncate", !value && "text-muted-foreground")}>
          {value ? employeeDisplayName(value.fullName, value.nickname) : placeholder}
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-border bg-card shadow-xl backdrop-blur-xl">
          <Command shouldFilter={false}>
            <div className="border-b border-border px-3">
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="พิมพ์ชื่อพนักงาน..."
                className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
            <Command.List className="max-h-56 overflow-y-auto p-1">
              {loading && (
                <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
                </div>
              )}
              {!loading && failed && (
                <div className="px-3 py-2 text-xs text-destructive">ค้นหาไม่สำเร็จ — ลองรีเฟรชหน้า หรือตรวจสิทธิ์การใช้งาน</div>
              )}
              {!loading && !failed && results.length === 0 && !query.trim() && (
                <div className="px-3 py-2 text-xs text-muted-foreground">พิมพ์ชื่อเพื่อค้นหา</div>
              )}
              {/* free-text: ใช้ชื่อที่พิมพ์เอง (ถ้าไม่มีในระบบ) */}
              {allowCustom && query.trim() && !results.some((e) => e.fullName === query.trim()) && (
                <Command.Item
                  value={`__custom__${query}`}
                  onSelect={() => { onChange({ id: null, fullName: query.trim(), department: null, custom: true }); setOpen(false); setQuery(""); }}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-primary data-[selected=true]:bg-primary/10"
                >
                  <span className="text-xs">➕ ใช้ชื่อ “{query.trim()}”</span>
                </Command.Item>
              )}
              {results.map((emp) => (
                <Command.Item
                  key={emp.id}
                  value={String(emp.id)}
                  onSelect={() => { onChange(emp); setOpen(false); setQuery(""); }}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-foreground data-[selected=true]:bg-primary/10 [&>*]:min-w-0"
                >
                  <div>
                    <p className="text-xs font-medium">{employeeDisplayName(emp.fullName, emp.nickname)}</p>
                    {emp.department && <p className="text-xs text-muted-foreground">{emp.department}</p>}
                  </div>
                  {value?.id === emp.id && <Check className="h-3.5 w-3.5 text-primary" />}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </div>
      )}
    </div>
  );
}
