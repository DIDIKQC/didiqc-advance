// ============================================================
// v9.68 — Seed lokal (SQLite db/custom.db) utk UI E2E:
//   admin (superadmin) + ua_v968 (8 data QC: GLUKOSA LOT-P1 ALAT A
//   GOD-PAP 5 data + KREATININ LOT-K1 ALAT B JAFFE 3 data) + ub_v968
//   (3 data GLUKOSA LOT-P1) + uc_v968 (tanpa data QC) → tabel
//   "D. Riwayat Input QC" Dashboard PG Analisis.
//   + Equipment & 1 reagen dgn 4 komponen biaya per tes terisi →
//   4 kolom baru tabel Reagents.
//   + lot QC ekstra utk uji filter ketik Lot QC (2 alat, 2 metode,
//   2 parameter).
// Jalankan: bun scripts/seed-v968.ts
// ============================================================
import { db } from "../src/lib/db";

const rid = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
const dISO = (off: number) => new Date(Date.now() - off * 86400000).toISOString().slice(0, 10);

async function main() {
  // cleanup idempotent
  const owners = ["ua_v968", "ub_v968", "uc_v968", "admin"];
  await db.inputQC.deleteMany({ where: { ownerUsername: { in: owners }, parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.lotQC.deleteMany({ where: { ownerUsername: { in: owners }, noLot: { in: ["LOT-P1", "LOT-K1", "LOT-X9"] } } });
  await db.parameters.deleteMany({ where: { ownerUsername: { in: owners }, parameter: { in: ["GLUKOSA", "KREATININ"] } } });
  await db.equipmentReagent.deleteMany({ where: { name: { startsWith: "Reagen Uji" } } });
  await db.equipment.deleteMany({ where: { nama: { startsWith: "ALAT UJI" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v968" } } });

  const mk = (username: string, fullName: string, role: string, lastLogin: Date | null) =>
    db.users.create({ data: { username, password: "didikqc123", fullName, email: username + "@didiqc.local", role, status: "active", approvedBy: "admin", approvedDate: new Date(), ...(lastLogin ? { lastLogin } : {}) } });

  const admin = await db.users.findUnique({ where: { username: "admin" } });
  if (admin) await db.users.update({ where: { username: "admin" }, data: { password: "didikqc123", role: "superadmin", status: "active", lastLogin: new Date() } });
  else await mk("admin", "Administrator", "superadmin", new Date());
  await mk("ua_v968", "Lab A (v968)", "user", new Date(Date.now() - 3600000));
  await mk("ub_v968", "Lab B (v968)", "user", null);
  await mk("uc_v968", "Lab C tanpa QC (v968)", "user", null);
  console.log("OK users (admin + ua/ub/uc_v968)");

  // lot + QC per akun (sama dgn backend test)
  const plan = [
    { owner: "ua_v968", param: "GLUKOSA", noLot: "LOT-P1", alat: "ALAT A", metode: "GOD-PAP", tea: 10, mean: 100, sd: 5, rows: [2, 3, 4, 5, 6], base: 100 },
    { owner: "ua_v968", param: "KREATININ", noLot: "LOT-K1", alat: "ALAT B", metode: "JAFFE", tea: 15, mean: 80, sd: 4, rows: [15, 16, 17], base: 80 },
    { owner: "ub_v968", param: "GLUKOSA", noLot: "LOT-P1", alat: "ALAT A", metode: "GOD-PAP", tea: 10, mean: 100, sd: 5, rows: [2, 3, 4], base: 100 },
  ];
  for (const sp of plan) {
    const par = await db.parameters.create({ data: { id: rid("PAR"), ownerUsername: sp.owner, parameter: sp.param, createdBy: "seed", bidang: "KimiaKlinik" } });
    const lot = await db.lotQC.create({
      data: {
        id: rid("LOT"), ownerUsername: sp.owner, paramID: par.id, noLot: sp.noLot, namaAlat: sp.alat, methode: sp.metode, satuan: "mg/dL",
        expiredDate: "2027-12-31", sumber: "Manufaktur", tea: sp.tea,
        meanL1: sp.mean, sdL1: sp.sd, targetL1: sp.mean,
      },
    });
    for (const off of sp.rows) {
      await db.inputQC.create({
        data: {
          id: rid("QC"), ownerUsername: sp.owner, paramID: par.id, lotID: lot.id, parameter: sp.param,
          noLot: lot.noLot, namaAlat: lot.namaAlat, tanggal: dISO(off),
          level1: sp.base + (off % 3) - 1, inputBy: "seed", validated: true, validatedBy: "seed", validatedDate: new Date(),
        },
      });
    }
  }
  // lot ekstra utk filter ketik Lot QC (milik admin)
  const parX = await db.parameters.create({ data: { id: rid("PAR"), ownerUsername: "admin", parameter: "GLUKOSA", createdBy: "seed", bidang: "KimiaKlinik" } });
  await db.lotQC.create({
    data: {
      id: rid("LOT"), ownerUsername: "admin", paramID: parX.id, noLot: "LOT-X9", namaAlat: "ALAT X", methode: "HEXOKINASE", satuan: "mg/dL",
      expiredDate: "2027-06-30", sumber: "Manufaktur", tea: 10, meanL1: 100, sdL1: 5, targetL1: 100,
    },
  });
  console.log("OK lot + 11 data QC (ua 8, ub 3) + lot LOT-X9");

  // equipment + reagen dgn 4 komponen biaya per tes
  const eq = await db.equipment.create({
    data: {
      id: rid("EQ"), equipmentId: "EQ-2027-801", nama: "ALAT UJI CHEMISTRY", brand: "UjiBrand", model: "UA-100", status: "active",
      lokasi: "Ruang Uji", pic: "admin", ownerUsername: "admin",
    },
  });
  await db.equipmentReagent.create({
    data: {
      id: rid("EQRGT"), equipmentId: eq.id, name: "Reagen Uji GLUKOSA", lotNo: "RG-2027-01", expiryDate: "2027-12-31",
      quantity: "2", unit: "Kit", notes: "seed v968 — 4 komponen biaya",
      ownershipStatus: "Milik Lab", price: 500000, testCount: 100, vendor: "Vendor Uji",
      costPerTest: 5000, supportInfra: 300,
      bhpPerTest: 500, qcCalPerTest: 750, sdmPerTest: 1000, overheadPerTest: 250,
      recommendedTariff: 9800, ownerUsername: "admin",
    },
  });
  console.log("OK equipment + reagen uji (4 komponen biaya terisi)");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
