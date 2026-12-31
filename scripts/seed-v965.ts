// ============================================================
// v9.65 — Seed lokal (SQLite db/custom.db) utk UI E2E pengaturan
// kolom Kinerja & Kinerja Sigma: admin (superadmin) + testuser (user),
// masing-masing param GLUKOSA + lot LOT-A1 alat DIALAB + 8 hari inputQC
// L1/L2, TEa GLUKOSA. Membersihkan kunci kinerja_cols* sebelum uji.
// Jalankan: bun scripts/seed-v965.ts
// ============================================================
import { db } from "../src/lib/db";

const rid = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

async function main() {
  await db.settings.deleteMany({ where: { key: { startsWith: "kinerja_cols" } } });
  await db.inputQC.deleteMany({ where: { parameter: "GLUKOSA" } });
  await db.lotQC.deleteMany({ where: { noLot: "LOT-A1" } });
  await db.parameters.deleteMany({ where: { parameter: "GLUKOSA" } });
  await db.daftarTEa.deleteMany({ where: { parameter: "GLUKOSA" } });

  // pastikan kedua akun ada & password standar uji
  for (const u of [
    { username: "admin", role: "superadmin", fullName: "Administrator" },
    { username: "testuser", role: "user", fullName: "Test User" },
  ]) {
    const exist = await db.users.findUnique({ where: { username: u.username } });
    if (exist) await db.users.update({ where: { username: u.username }, data: { password: "didikqc123", role: u.role, status: "active" } });
    else await db.users.create({ data: { username: u.username, password: "didikqc123", fullName: u.fullName, role: u.role, status: "active", approvedBy: "system", approvedDate: new Date() } });
  }
  console.log("OK users");

  for (const [owner, shift] of Object.entries({ admin: 0, testuser: 4 }) as [string, number][]) {
    const param = await db.parameters.create({ data: { id: rid("PAR"), ownerUsername: owner, parameter: "GLUKOSA", createdBy: "seed", bidang: "KimiaKlinik" } });
    const lot = await db.lotQC.create({
      data: {
        id: rid("LOT"), ownerUsername: owner, paramID: param.id, noLot: "LOT-A1", namaAlat: "DIALAB", methode: "GOD-PAP", satuan: "mg/dL",
        expiredDate: "2027-12-31", sumber: "Manufaktur", tea: 10,
        meanL1: 100, sdL1: 5, targetL1: 100, meanL2: 200, sdL2: 8, targetL2: 200,
      },
    });
    for (let i = 0; i < 8; i++) {
      const d = new Date(Date.now() - (8 - i) * 86400000);
      await db.inputQC.create({
        data: {
          id: rid("QC"), ownerUsername: owner, paramID: param.id, lotID: lot.id, parameter: "GLUKOSA",
          noLot: lot.noLot, namaAlat: lot.namaAlat, tanggal: d.toISOString().slice(0, 10),
          level1: 100 + shift + (i % 3) - 1, level2: 200 + shift / 2 + (i % 2), inputBy: "seed", validated: true, validatedBy: "seed", validatedDate: new Date(),
        },
      });
    }
    console.log("OK qc", owner);
  }

  await db.daftarTEa.createMany({
    data: [
      { id: rid("TEA"), paramID: null, parameter: "GLUKOSA", nilaiTEa: 10, referensi: "CLIA 2024", ownerUsername: "admin" },
      { id: rid("TEA"), paramID: null, parameter: "GLUKOSA", nilaiTEa: 10, referensi: "CLIA 2024", ownerUsername: "testuser" },
    ],
  });
  console.log("OK TEa");
  console.log("SEED V965 DONE");
}
main().catch((e) => { console.error("SEED ERROR:", e); process.exit(1); }).finally(async () => { await db.$disconnect(); });
