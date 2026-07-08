import { initials } from "@/lib/user-display";
import { cn } from "@/lib/utils";

/**
 * Avatar — รูปบุคคล (photo) หรือ fallback เป็นอักษรย่อ
 * ใช้ร่วมกันทั้งการ์ดผู้ใช้ (settings) และหน้าโปรไฟล์
 */
export function Avatar({
  src,
  name,
  email,
  size = 56,
  className,
}: {
  src?: string | null;
  name?: string | null;
  email?: string | null;
  size?: number;
  className?: string;
}) {
  const dim = { width: size, height: size };
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={src}
        alt={name ?? email ?? "avatar"}
        style={dim}
        className={cn("shrink-0 rounded-2xl border border-primary/25 object-cover", className)}
      />
    );
  }
  return (
    <div
      style={dim}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 font-bold text-primary",
        className
      )}
      aria-hidden="true"
    >
      {initials(name, email)}
    </div>
  );
}
