// ============================================================
// v9.64 — Seed lokal (SQLite) utk UI E2E:
//   admin + 2 akun user (usera_v964, userb_v964), masing2 param GLUKOSA +
//   lot LOT-A1 alat DIALAB + inputQC (variasi nilai utk Z-score),
//   DaftarTEa, Equipment + Maintenance + Reagents (admin).
// Jalankan: bun scripts/seed-v964.ts
// ============================================================
import { db } from "../src/lib/db";

const rid = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

async function main() {
  await db.pgReportRecipient.deleteMany({});
  await db.pgReport.deleteMany({});
  await db.users.deleteMany({ where: { username: { endsWith: "_v964" } } });
  await db.parameters.deleteMany({ where: { ownerUsername: { endsWith: "_v964" } } });
  await db.daftarTEa.deleteMany({ where: { ownerUsername: { endsWith: "_v964" } } });
  await db.equipmentReagent.deleteMany({ where: { ownerUsername: "admin" } });
  await db.equipmentMaintenance.deleteMany({ where: { ownerUsername: "admin" } });
  await db.equipment.deleteMany({ where: { ownerUsername: "admin" } });

  await db.users.createMany({
    data: [
      { username: "admin", password: "didikqc123", fullName: "Administrator", email: "admin@didiqc.local", role: "superadmin", status: "active", approvedBy: "system", approvedDate: new Date(), imgAnalAccess: true },
      { username: "usera_v964", password: "didikqc123", fullName: "Lab A (v964)", role: "user", status: "active", approvedBy: "admin", approvedDate: new Date() },
      { username: "userb_v964", password: "didikqc123", fullName: "Lab B (v964)", role: "user", status: "active", approvedBy: "admin", approvedDate: new Date() },
    ],
  });
  console.log("OK users");

  // param + lot + QC per akun — lot sama (LOT-A1, DIALAB) agar jadi peer group
  const plan: Record<string, { shift: number; levels: [number, number] }> = {
    admin: { shift: 0, levels: [100, 200] }, // dekat target → OK
    usera_v964: { shift: 18, levels: [100, 200] }, // L1 +3.6σ (action), L2 dekat
    userb_v964: { shift: -6, levels: [100, 200] }, // L1 -1.2σ (OK), L2 warning-ish
  };
  const sd = 5;
  for (const [owner, cfg] of Object.entries(plan)) {
    const param = await db.parameters.create({ data: { id: rid("PAR"), ownerUsername: owner, parameter: "GLUKOSA", createdBy: "seed", bidang: "KimiaKlinik" } });
    const lot = await db.lotQC.create({
      data: {
        id: rid("LOT"), ownerUsername: owner, paramID: param.id, noLot: "LOT-A1", namaAlat: "DIALAB", methode: "GOD-PAP", satuan: "mg/dL",
        expiredDate: "2027-12-31", sumber: "Manufaktur", tea: 10,
        meanL1: 100, sdL1: sd, targetL1: 100, meanL2: 200, sdL2: 8, targetL2: 200,
      },
    });
    const vals: number[] = [];
    for (let i = 0; i < 8; i++) vals.push(cfg.levels[0] + cfg.shift + (i % 3) - 1);
    for (let i = 0; i < 8; i++) {
      const d = new Date(Date.now() - (8 - i) * 86400000);
      await db.inputQC.create({
        data: {
          id: rid("QC"), ownerUsername: owner, paramID: param.id, lotID: lot.id, parameter: "GLUKOSA",
          noLot: lot.noLot, namaAlat: lot.namaAlat, tanggal: d.toISOString().slice(0, 10),
          level1: vals[i], level2: cfg.levels[1] + cfg.shift / 2 + (i % 2), inputBy: "seed", validated: true, validatedBy: "seed", validatedDate: new Date(),
        },
      });
    }
    console.log("OK qc", owner);
  }

  await db.daftarTEa.createMany({
    data: [
      { id: rid("TEA"), paramID: null, parameter: "GLUKOSA", nilaiTEa: 10, referensi: "CLIA 2024", ownerUsername: "admin" },
      { id: rid("TEA"), paramID: null, parameter: "KREATININ", nilaiTEa: 15, referensi: "Ricos Desirable", ownerUsername: "admin" },
    ],
  });
  console.log("OK daftar TEa");

  // Equipment + Maintenance (2 baris) + Reagents (2 baris)
  const eq = await db.equipment.create({
    data: {
      id: rid("EQ"), equipmentId: "EQ-2026-901", nama: "DIALAB AUTOLYZER", brand: "Dialab", model: "BA-400", status: "active",
      lokasi: "Ruang Kimia Klinik", pic: "admin", ownerUsername: "admin",
    },
  });
  await db.equipmentMaintenance.createMany({
    data: [
      { id: rid("EQMNT"), equipmentId: eq.id, type: "preventive", date: "2026-12-10", engineer: "Teknisi A", description: "Pembersihan optic & kalibrasi rutin mingguan dengan verifikasi QC sebelum digunakan kembali", cost: 250000, status: "done", nextDate: "2027-01-10", ownerUsername: "admin" },
      { id: rid("EQMNT"), equipmentId: eq.id, type: "corrective", date: "2026-12-20", engineer: "Teknisi B", description: "Ganti proba sample aspirator yang macet, uji fungsi 3 kali", cost: 750000, status: "in-progress", nextDate: "2027-02-01", ownerUsername: "admin" },
    ],
  });
  await db.equipmentReagent.createMany({
    data: [
      { id: rid("EQRGT"), equipmentId: eq.id, name: "Reagen Glukosa GOD-PAP", lotNo: "GLU-2026-01", expiryDate: "2027-06-30", quantity: "5", unit: "Vial", notes: "simpan 2-8°C", ownershipStatus: "Milik Sendiri", price: 1000000, testCount: 500, vendor: "PT Kimia Farma", costPerTest: 2000, supportInfra: 100000, recommendedTariff: 129100, bhpPerTest: 500, qcCalPerTest: 250, sdmPerTest: 300, overheadPerTest: 200, ownerUsername: "admin" },
      { id: rid("EQRGT"), equipmentId: eq.id, name: "Calibrator Glukosa", lotNo: "CAL-2026-02", expiryDate: "2027-03-31", quantity: "2", unit: "Box", notes: "", ownershipStatus: "KSO", price: 800000, testCount: 400, vendor: "PT Sigma Aldrich ID", costPerTest: 2000, supportInfra: 50000, recommendedTariff: 66200, bhpPerTest: 100, qcCalPerTest: 200, sdmPerTest: 250, overheadPerTest: 150, ownerUsername: "admin" },
    ],
  });
  console.log("OK equipment/maintenance/reagents");
  console.log("SEED V964 DONE");
}
main().catch((e) => { console.error("SEED ERROR:", e); process.exit(1); }).finally(async () => { await db.$disconnect(); });
