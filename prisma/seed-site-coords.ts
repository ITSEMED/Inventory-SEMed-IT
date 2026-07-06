/**
 * Seed default GPS coordinates (Bangkok area) for existing sites.
 * Placeholder only — replace with real coordinates in Settings later.
 * Run: tsx prisma/seed-site-coords.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

// Slightly offset default points around central Bangkok so markers don't overlap
const DEFAULTS: Record<string, { lat: number; lng: number }> = {
  "111": { lat: 13.7563, lng: 100.5018 },
  "115": { lat: 13.7580, lng: 100.5035 },
  "123": { lat: 13.7547, lng: 100.5001 },
};

async function main() {
  for (const [code, coords] of Object.entries(DEFAULTS)) {
    const site = await prisma.site.findUnique({ where: { code } });
    if (!site) { console.log(`Site ${code} not found, skipping`); continue; }
    if (site.latitude != null && site.longitude != null) {
      console.log(`Site ${code} already has coordinates, skipping`);
      continue;
    }
    await prisma.site.update({
      where: { code },
      data: { latitude: coords.lat, longitude: coords.lng },
    });
    console.log(`✓ Site ${code} → ${coords.lat}, ${coords.lng}`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
