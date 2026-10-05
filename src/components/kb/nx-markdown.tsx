"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "@/styles/nx-theme.css";
import "./nx-kb.css";

/**
 * ตัวแสดง Markdown ของธีม nx (หน้า /kb ฝั่งเจ้าหน้าที่) — สไตล์อยู่ที่ .nxk-md ใน nx-kb.css
 * ไม่เปิด rehype-raw โดยเจตนาเหมือน MarkdownView เดิม (กัน XSS จาก HTML ดิบ) · ตารางห่อด้วย .tw ให้เลื่อนแนวนอนในกรอบ
 * ไม่ให้ดันหน้ากว้าง · หน้าสาธารณะ /kb/[token] ยังใช้ MarkdownView เดิม (ยังไม่ได้ย้ายเข้าธีม nx)
 */
export function NxMarkdown({ content }: { content: string }) {
  return (
    <div className="nxk-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ table: ({ children }) => <div className="tw"><table>{children}</table></div> }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
