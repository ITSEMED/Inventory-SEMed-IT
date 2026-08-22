"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  addBlacklistEntry,
  toggleBlacklistEntry,
  removeBlacklistEntry,
  addEdrProductName,
  toggleEdrProductName,
  removeEdrProductName,
} from "@/lib/actions/agent-computers";

type BlacklistEntry = { id: number; keyword: string; category: string | null; isActive: boolean };
type EdrName = { id: number; keyword: string; isActive: boolean };

export function BlacklistSettings({ blacklist, edrNames }: { blacklist: BlacklistEntry[]; edrNames: EdrName[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <BlacklistCard blacklist={blacklist} />
      <EdrCard edrNames={edrNames} />
    </div>
  );
}

function BlacklistCard({ blacklist }: { blacklist: BlacklistEntry[] }) {
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleAdd() {
    if (!keyword.trim()) return;
    startTransition(async () => {
      const res = await addBlacklistEntry(keyword, category);
      if (!res.ok) { setError(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      setError(null);
      setKeyword("");
      setCategory("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Blacklist ซอฟต์แวร์ ({blacklist.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="คำค้น (keyword)" className="min-w-[10rem] flex-1">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="เช่น kmspico" />
          </Field>
          <Field label="หมวด (ไม่บังคับ)" className="min-w-[8rem] flex-1">
            <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="crack/kms/torrent" />
          </Field>
          <Button onClick={handleAdd} disabled={isPending || !keyword.trim()}>เพิ่ม</Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="space-y-1">
          {blacklist.map((b) => (
            <div key={b.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-2 py-1.5 text-sm">
              <div>
                <span className="font-medium">{b.keyword}</span>
                {b.category && <span className="ml-1.5 text-xs text-muted-foreground">({b.category})</span>}
              </div>
              {/* checkbox/ปุ่มลบเดิม 16px ตรง ๆ ไม่มีพื้นที่แตะเพิ่ม — ต่ำกว่าเกณฑ์ 44px มือถือ
                  (DESIGN.md §6 / audit 2569-08-22) ครอบด้วย label/button ขนาด 44px แทน ตัวไอคอนยังเท่าเดิม */}
              <div className="flex items-center gap-1">
                <label className="flex h-11 w-11 cursor-pointer items-center justify-center" title="เปิดใช้งาน">
                  <input
                    type="checkbox"
                    checked={b.isActive}
                    onChange={(e) => startTransition(async () => { await toggleBlacklistEntry(b.id, e.target.checked); })}
                    className="h-4 w-4 cursor-pointer accent-primary"
                  />
                </label>
                <button type="button" aria-label={`ลบ ${b.keyword}`} onClick={() => startTransition(async () => { await removeBlacklistEntry(b.id); })} className="flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-destructive">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          {blacklist.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มีรายการ</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function EdrCard({ edrNames }: { edrNames: EdrName[] }) {
  const [keyword, setKeyword] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleAdd() {
    if (!keyword.trim()) return;
    startTransition(async () => {
      const res = await addEdrProductName(keyword);
      if (!res.ok) { setError(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      setError(null);
      setKeyword("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">รายชื่อ EDR ({edrNames.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="ชื่อ EDR (keyword)" className="min-w-[10rem] flex-1">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="เช่น Sangfor" />
          </Field>
          <Button onClick={handleAdd} disabled={isPending || !keyword.trim()}>เพิ่ม</Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="space-y-1">
          {edrNames.map((e) => (
            <div key={e.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-2 py-1.5 text-sm">
              <span className="font-medium">{e.keyword}</span>
              <div className="flex items-center gap-1">
                <label className="flex h-11 w-11 cursor-pointer items-center justify-center" title="เปิดใช้งาน">
                  <input
                    type="checkbox"
                    checked={e.isActive}
                    onChange={(ev) => startTransition(async () => { await toggleEdrProductName(e.id, ev.target.checked); })}
                    className="h-4 w-4 cursor-pointer accent-primary"
                  />
                </label>
                <button type="button" aria-label={`ลบ ${e.keyword}`} onClick={() => startTransition(async () => { await removeEdrProductName(e.id); })} className="flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-destructive">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          {edrNames.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มีรายการ</p>}
        </div>
      </CardContent>
    </Card>
  );
}
