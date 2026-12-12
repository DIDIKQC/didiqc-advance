// ============================================================
// v9.57 — E2E test lokal (SQLite) untuk perubahan getInputQCForHapus:
//   payload.namaAlat = filter berdasarkan nama alat (substring,
//   case-insensitive) + regresi filter lama (paramIDs, startDate, endDate).
// Jalankan: bun scripts/test-hapus-alat-v957.ts
// ============================================================
import { db } from "@/lib/db";
import { getInputQCForHapus } from "@/lib/backend/smart-import";

const OWNER = "testowner_v957";

async function seed() {
  // bersihkan data uji lama (idempotent)
  await db.inputQC.deleteMany({ where: { ownerUsername: OWNER } });
  await db.historiQC.deleteMany({ where: { ownerUsername: OWNER } });
  await db.lotQC.deleteMany({ where: { ownerUsername: OWNER } });
  await db.parameters.deleteMany({ where: { ownerUsername: OWNER } });
  await db.logActivity.deleteMany({ where: { username: OWNER } });

  await db.parameters.createMany({
    data: [
      { id: "PAR_1", parameter: "GLUKOSA", ownerUsername: OWNER, createdBy: OWNER, bidang: "Kimia Klinis" },
      { id: "PAR_2", parameter: "HEMOGLOBIN", ownerUsername: OWNER, createdBy: OWNER, bidang: "Hematologi" },
    ],
  });
  await db.lotQC.createMany({
    data: [
      { id: "LOT_1", paramID: "PAR_1", noLot: "L123", namaAlat: "Cobas c311", ownerUsername: OWNER },
      { id: "LOT_2", paramID: "PAR_2", noLot: "H999", namaAlat: "Sysmex XN-1000", ownerUsername: OWNER },
    ],
  });
  await db.inputQC.createMany({
    data: [
      { id: "QC_1", paramID: "PAR_1", lotID: "LOT_1", parameter: "GLUKOSA", noLot: "L123", namaAlat: "Cobas c311", tanggal: "2026-01-10", level1: 100, inputBy: OWNER, ownerUsername: OWNER },
      { id: "QC_2", paramID: "PAR_1", lotID: "LOT_1", parameter: "GLUKOSA", noLot: "L123", namaAlat: "Cobas c311", tanggal: "2026-02-15", level2: 260, inputBy: OWNER, ownerUsername: OWNER },
      { id: "QC_3", paramID: "PAR_2", lotID: "LOT_2", parameter: "HEMOGLOBIN", noLot: "H999", namaAlat: "Sysmex XN-1000", tanggal: "2026-01-20", level1: 14, inputBy: OWNER, ownerUsername: OWNER },
      { id: "QC_4", paramID: "PAR_2", lotID: "LOT_2", parameter: "HEMOGLOBIN", noLot: "H999", namaAlat: "Sysmex XN-1000", tanggal: "2026-03-05", level3: 31, inputBy: OWNER, ownerUsername: OWNER },
      { id: "QC_5", paramID: "PAR_1", lotID: "LOT_1", parameter: "GLUKOSA", noLot: "L123", namaAlat: null, tanggal: "2026-03-10", level1: 105, inputBy: OWNER, ownerUsername: OWNER },
    ],
  });
}

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra) : ""); }
}
function ids(rows: any[]) { return rows.map((r) => r.qcID).sort(); }

async function main() {
  await seed();

  // T1 — tanpa filter: semua 5 baris (perilaku lama utuh)
  let r = await getInputQCForHapus([OWNER, {}], null);
  check("T1 tanpa filter = 5 baris", r.length === 5, { got: ids(r) });

  // T2 — namaAlat lowercase substring "cobas" → 2 baris (QC_1, QC_2), QC_5 (namaAlat NULL) tidak ikut
  r = await getInputQCForHapus([OWNER, { namaAlat: "cobas" }], null);
  check("T2 namaAlat 'cobas' = [QC_1,QC_2]", JSON.stringify(ids(r)) === JSON.stringify(["QC_1", "QC_2"]), { got: ids(r) });

  // T3 — namaAlat uppercase penuh "COBAS C311" → 2 baris (case-insensitive)
  r = await getInputQCForHapus([OWNER, { namaAlat: "COBAS C311" }], null);
  check("T3 namaAlat 'COBAS C311' = [QC_1,QC_2]", JSON.stringify(ids(r)) === JSON.stringify(["QC_1", "QC_2"]), { got: ids(r) });

  // T4 — namaAlat "sysmex" → 2 baris
  r = await getInputQCForHapus([OWNER, { namaAlat: "sysmex" }], null);
  check("T4 namaAlat 'sysmex' = [QC_3,QC_4]", JSON.stringify(ids(r)) === JSON.stringify(["QC_3", "QC_4"]), { got: ids(r) });

  // T5 — kombinasi namaAlat + paramIDs
  r = await getInputQCForHapus([OWNER, { namaAlat: "cobas", paramIDs: ["PAR_1"] }], null);
  check("T5 cobas+PAR_1 = [QC_1,QC_2]", JSON.stringify(ids(r)) === JSON.stringify(["QC_1", "QC_2"]), { got: ids(r) });
  r = await getInputQCForHapus([OWNER, { namaAlat: "cobas", paramIDs: ["PAR_2"] }], null);
  check("T5b cobas+PAR_2 = []", r.length === 0, { got: ids(r) });

  // T6 — namaAlat + startDate
  r = await getInputQCForHapus([OWNER, { namaAlat: "cobas", startDate: "2026-02-01" }], null);
  check("T6 cobas mulai 2026-02-01 = [QC_2]", JSON.stringify(ids(r)) === JSON.stringify(["QC_2"]), { got: ids(r) });

  // T7 — namaAlat + rentang tanggal penuh (Januari)
  r = await getInputQCForHapus([OWNER, { namaAlat: "cobas", startDate: "2026-01-01", endDate: "2026-01-31" }], null);
  check("T7 cobas Jan-2026 = [QC_1]", JSON.stringify(ids(r)) === JSON.stringify(["QC_1"]), { got: ids(r) });

  // T8 — namaAlat tidak cocok → 0 baris
  r = await getInputQCForHapus([OWNER, { namaAlat: "Architect" }], null);
  check("T8 namaAlat tak cocok = []", r.length === 0, { got: ids(r) });

  // T9 (regresi) — tanpa namaAlat + paramIDs [PAR_1] → 3 baris (termasuk QC_5 NULL)
  r = await getInputQCForHapus([OWNER, { paramIDs: ["PAR_1"] }], null);
  check("T9 paramIDs PAR_1 = [QC_1,QC_2,QC_5]", JSON.stringify(ids(r)) === JSON.stringify(["QC_1", "QC_2", "QC_5"]), { got: ids(r) });

  // T10 (regresi) — rentang tanggal tanpa namaAlat
  r = await getInputQCForHapus([OWNER, { startDate: "2026-01-01", endDate: "2026-01-31" }], null);
  check("T10 rentang Jan = [QC_1,QC_3]", JSON.stringify(ids(r)) === JSON.stringify(["QC_1", "QC_3"]), { got: ids(r) });

  // T11 (regresi) — payload kosong utk owner lain → 0 baris (scoping owner)
  r = await getInputQCForHapus(["owner_lain", {}], null);
  check("T11 scoping owner lain = []", r.length === 0, { got: ids(r) });

  console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });
