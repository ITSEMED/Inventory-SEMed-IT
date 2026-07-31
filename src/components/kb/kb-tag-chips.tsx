import { Tag } from "lucide-react";

/** แถวแท็กแบบอ่านอย่างเดียว — ใช้ทั้งหน้าภายใน (/kb/article/[id]) และหน้าสาธารณะ (/kb/[token]) */
export function KbTagChips({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-full border border-border bg-foreground/[0.03] px-2.5 py-1 text-2xs font-medium text-muted-foreground">
          <Tag className="h-3 w-3" aria-hidden="true" /> {t}
        </span>
      ))}
    </div>
  );
}
