"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** เรนเดอร์ Markdown แบบ sanitized — ไม่เปิด rehype-raw โดยเจตนา (หน้านี้เป็นหน้าสาธารณะไม่ล็อกอิน ต้องกัน XSS จาก HTML ดิบ) */
export function MarkdownView({ content }: { content: string }) {
  return (
    <div
      // เนื้อหาบทความคือ "อ่านยาว" ไม่ใช่ป้ายกำกับ — ใช้ text-base (17px) ไม่ใช่ text-sm เหมือนหน้าอื่น
      // หัวข้อเลื่อนขึ้นตามหนึ่งขั้นเพื่อคงลำดับชั้น และ inline code ขยับเป็น text-xs
      // (ฟอนต์ mono ดูเล็กกว่าฟอนต์ปกติที่ขนาดเท่ากัน ที่ text-2xs เดิมจึงเล็กเกินไปในย่อหน้า)
      className="max-w-none space-y-3 text-base leading-relaxed text-foreground/90
        [&_h1]:mt-5 [&_h1]:font-manrope [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-foreground
        [&_h2]:mt-5 [&_h2]:font-manrope [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground
        [&_h3]:mt-4 [&_h3]:font-manrope [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-foreground
        [&_p]:leading-relaxed
        [&_a]:text-primary [&_a]:underline-offset-2 [&_a]:hover:underline
        [&_strong]:font-semibold [&_strong]:text-foreground
        [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mt-1
        [&_code]:rounded [&_code]:bg-foreground/[0.06] [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-primary
        [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-foreground/[0.05] [&_pre]:p-3
        [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground
        [&_hr]:border-border
        [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-foreground/[0.03] [&_th]:p-2 [&_th]:text-left [&_td]:border [&_td]:border-border [&_td]:p-2
        [&_img]:max-w-full [&_img]:rounded-lg"
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
