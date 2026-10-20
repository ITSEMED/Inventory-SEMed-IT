import type { MetadataRoute } from "next";

/** ระบบภายในองค์กร — ไม่ให้เครื่องมือค้นหาเก็บหน้าใดเลย (คู่กับ metadata.robots ใน app/layout.tsx) */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
