/**
 * เรนเดอร์ PDF จริงด้วย react-pdf แล้วอ่านกลิฟที่ถูกวาดกลับมา — ใช้โดย pdf-fonts.test.ts เท่านั้น
 * ต้องรันเป็นโปรเซสแยก (`node --import tsx <ไฟล์นี้>`): ชุดเทสต์รันด้วย --conditions=react-server
 * (scripts/run-tests.mjs) ซึ่ง reconciler ของ react-pdf ทำงานไม่ได้ในโหมดนั้น
 * พิมพ์ JSON บรรทัดเดียว: [{ width, drawn }] — drawn คือข้อความที่วาดจริง ตัดช่องว่างและจุดตัดล่องหนออกแล้ว
 */
import React from "react";
import path from "node:path";
import { Document, Font, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { decomposeSaraAm, lineBreakPieces } from "./pdf-fonts";

const ZWNBSP = "﻿";

async function main() {
  const [text, ...widths] = process.argv.slice(2);
  Font.register({ family: "Sarabun", fonts: [{ src: path.resolve("public/fonts/Sarabun-Regular.ttf") }] });
  // กติกาเดียวกับ registerPdfFonts() (ที่นั่นลงทะเบียนฟอนต์ด้วย URL ของเบราว์เซอร์ จึงเรียกตรง ๆ จาก Node ไม่ได้)
  Font.registerHyphenationCallback((word) => lineBreakPieces(word).flatMap((p, i) => (i ? [ZWNBSP, p] : [p])).map(decomposeSaraAm));
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const out: { width: number; drawn: string }[] = [];
  for (const width of widths.map(Number)) {
    const buf = await renderToBuffer(
      React.createElement(Document, null, React.createElement(Page, { size: "A4" },
        React.createElement(View, { style: { width } }, React.createElement(Text, { style: { fontFamily: "Sarabun", fontSize: 10 } }, text)))),
    );
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, verbosity: 0 }).promise;
    const items = (await (await doc.getPage(1)).getTextContent()).items as { str: string }[];
    out.push({ width, drawn: items.map((i) => i.str).join("").replace(/[\s﻿​]/g, "") });
  }
  console.log(JSON.stringify(out));
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
