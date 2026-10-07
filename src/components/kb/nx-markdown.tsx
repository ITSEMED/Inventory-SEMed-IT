"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "@/styles/nx-theme.css";
import "./nx-kb.css";

/**
 * ตัวแสดง Markdown ของธีม nx (หน้า /kb ฝั่งเจ้าหน้าที่ และหน้าสาธารณะ /kb/[token]) — สไตล์อยู่ที่ .nxk-md ใน nx-kb.css
 * ไม่เปิด rehype-raw โดยเจตนา (หน้าสาธารณะไม่ล็อกอินก็ใช้ตัวนี้ ต้องกัน XSS จาก HTML ดิบ) · ตารางห่อด้วย .tw ให้เลื่อนแนวนอนในกรอบ
 * ไม่ให้ดันหน้ากว้าง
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
