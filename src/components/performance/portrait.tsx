"use client";

import Image from "next/image";
import type { BoardEmployee } from "./types";

/** ภาพนิ่งของตัวละคร: เฟรมแรกของคลิปก่อน ไม่มีคลิปใช้รูปโปรไฟล์ ไม่มีทั้งคู่ใช้อักษรตัวแรก */
export function portraitOf(e: BoardEmployee): string | null {
  return e.clipPosterUrl ?? e.photoUrl;
}

export function Portrait({ employee, sizes }: { employee: BoardEmployee; sizes: string }) {
  const src = portraitOf(employee);
  if (!src) return <span className="ini" aria-hidden="true">{employee.fullName.trim().slice(0, 1).toUpperCase()}</span>;
  return <Image src={src} alt="" fill sizes={sizes} className="nxpb-pic" />;
}
