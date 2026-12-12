// ============================================================
// v9.58 — E2E test lokal (SQLite) untuk:
//   1. saveLotQC/getLotQC: kolom Nilai minimum & Nilai maksimum
//      Insert Kit per level (min/max Insert Kit L1/L2/L3) tersimpan,
//      terbaca, kosong → null.
//   2. saveSdInsertKitFormula: guard superadmin + pilihan divisor 6/4,
//      settings key "sd_insertkit_formula".
//   3. saveInsertKitDoc/getInsertKitDocs: guard superadmin asli,
//      validasi fileUrl R2 folder file_image_didiqc/.../insertkit/,
//      daftar untuk semua akun.
// Jalankan: bun scripts/test-insertkit-v958.ts   (schema sementara SQLite)
// ============================================================
import { db } from "@/lib/db";
import { saveLotQC, getLotQC, saveSdInsertKitFormula } from "@/lib/backend/master-data";
import { saveInsertKitDoc, getInsertKitDocs } from "@/lib/backend/insertkit";
import type { SessionData } from "@/lib/session";

const OWNER = "testowner_v958";
function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || OWNER,
    role: o.role || "user",
    fullName: o.fullName || "Test Owner",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ role: "superadmin" });
const USER = mkSession({ role: "user" });
const SECONDARY = mkSession({ role: "superadmin", isSecondary: true });

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) { pass++; console.log("PASS:", name); }
  else { fail++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra) : ""); }
}

async function main() {
  // bersihkan sisa uji (idempotent)
  await db.lotQC.deleteMany({ where: { ownerUsername: OWNER } });
  await db.settings.deleteMany({ where: { key: "sd_insertkit_formula" } });
  await db.insertKitDoc.deleteMany({});
  await db.logActivity.deleteMany({ where: { username: OWNER } });

  // ---------- 1. Lot QC min/max Insert Kit ----------
  console.log("\n== 1. saveLotQC/getLotQC min & max Insert Kit ==");
  const r1 = await saveLotQC([{
    paramID: "PAR_X", noLot: "LOT958",
    meanL1: 100, sdL1: 5, targetL1: 100,
    minInsertKitL1: "2.5", maxInsertKitL1: "12.5",
    minInsertKitL2: "10", maxInsertKitL2: "40",
    // L3 dikosongkan → null
  }, OWNER, OWNER], SA);
  check("saveLotQC ok", r1.ok === true, r1);

  const lots1 = await getLotQC([OWNER, "superadmin"], SA);
  const lot1: any = lots1.find((l: any) => l.noLot === "LOT958");
  if (!lot1) { fail++; console.log("FAIL: lot LOT958 tidak ditemukan"); process.exit(1); }
  check("getLotQC 1 baris", lots1.length === 1, lots1.length);
  check("minInsertKitL1 = 2.5", lot1?.minInsertKitL1 === 2.5, lot1?.minInsertKitL1);
  check("maxInsertKitL1 = 12.5", lot1?.maxInsertKitL1 === 12.5, lot1?.maxInsertKitL1);
  check("minInsertKitL2 = 10", lot1?.minInsertKitL2 === 10, lot1?.minInsertKitL2);
  check("maxInsertKitL2 = 40", lot1?.maxInsertKitL2 === 40, lot1?.maxInsertKitL2);
  check("minInsertKitL3 = null", lot1?.minInsertKitL3 === null, lot1?.minInsertKitL3);
  check("maxInsertKitL3 = null", lot1?.maxInsertKitL3 === null, lot1?.maxInsertKitL3);

  // Edit lot: ubah L1, kosongkan L2 → null
  const r1b = await saveLotQC([{
    lotID: lot1.lotID, paramID: "PAR_X", noLot: "LOT958",
    meanL1: 100, sdL1: 1.6667,
    minInsertKitL1: "0", maxInsertKitL1: "10",
    minInsertKitL2: "", maxInsertKitL2: "",
  }, OWNER, OWNER], SA);
  check("saveLotQC edit ok", r1b.ok === true, r1b);
  const lots2 = await getLotQC([OWNER, "superadmin"], SA);
  const lot2 = lots2.find((l: any) => l.noLot === "LOT958");
  check("edit: minInsertKitL1 = 0", lot2?.minInsertKitL1 === 0, lot2?.minInsertKitL1);
  check("edit: maxInsertKitL1 = 10", lot2?.maxInsertKitL1 === 10, lot2?.maxInsertKitL1);
  check("edit: L2 kosong → null", lot2?.minInsertKitL2 === null && lot2?.maxInsertKitL2 === null, lot2);
  check("edit: sdL1 tersimpan 1.6667", lot2?.sdL1 === 1.6667, lot2?.sdL1);

  // ---------- 2. saveSdInsertKitFormula ----------
  console.log("\n== 2. saveSdInsertKitFormula (Pengaturan) ==");
  const r2a = await saveSdInsertKitFormula([{ divisor: "4" }], SA);
  check("superadmin set 4 ok", r2a.ok === true && r2a.sd_insertkit_formula === "4", r2a);
  let srow = await db.settings.findFirst({ where: { key: "sd_insertkit_formula" } });
  check("settings row = 4", srow?.value === "4", srow);
  const r2b = await saveSdInsertKitFormula([{ divisor: "6" }], USER);
  check("user biasa ditolak", r2b.ok === false, r2b);
  const r2c = await saveSdInsertKitFormula([{ divisor: "5" }], SA);
  check("divisor invalid ditolak", r2c.ok === false, r2c);
  const r2d = await saveSdInsertKitFormula([{ divisor: "6" }], SECONDARY);
  check("password tambahan ditolak", r2d.ok === false, r2d);
  const r2e = await saveSdInsertKitFormula([{ divisor: "6" }], SA);
  check("superadmin set 6 ok", r2e.ok === true, r2e);
  srow = await db.settings.findFirst({ where: { key: "sd_insertkit_formula" } });
  check("settings row kembali 6", srow?.value === "6", srow);

  // ---------- 3. Insert Kit Doc ----------
  console.log("\n== 3. saveInsertKitDoc/getInsertKitDocs ==");
  const urlOk = "/api/files/file_image_didiqc/" + SA.username + "/insertkit/kit-a.pdf";
  const r3a = await saveInsertKitDoc([{ namaInsertKit: "Kit A", noLot: "IK-001", expiredDate: "2027-12-31", fileUrl: urlOk, fileName: "kit-a.pdf", fileSize: 12345 }], SA);
  check("superadmin simpan ok", r3a.ok === true, r3a);
  check("id prefix INSKIT", String(r3a.id || "").indexOf("INSKIT_") === 0, r3a);
  const r3b = await saveInsertKitDoc([{ namaInsertKit: "Kit B", noLot: "IK-002", fileUrl: urlOk }], USER);
  check("user ditolak", r3b.ok === false, r3b);
  const r3c = await saveInsertKitDoc([{ namaInsertKit: "Kit C", noLot: "IK-003", fileUrl: urlOk }], SECONDARY);
  check("password tambahan ditolak", r3c.ok === false, r3c);
  const r3d = await saveInsertKitDoc([{ namaInsertKit: "Kit D", noLot: "IK-004", fileUrl: "/api/files/other-folder/x.pdf" }], SA);
  check("fileUrl bukan folder insertkit ditolak", r3d.ok === false, r3d);
  const r3e = await saveInsertKitDoc([{ namaInsertKit: "", noLot: "IK-005", fileUrl: urlOk }], SA);
  check("nama kosong ditolak", r3e.ok === false, r3e);
  const r3f = await saveInsertKitDoc([{ namaInsertKit: "Kit F", noLot: "", fileUrl: urlOk }], SA);
  check("noLot kosong ditolak", r3f.ok === false, r3f);

  const docs = await getInsertKitDocs([], USER);
  check("getInsertKitDocs bisa diakses user biasa", Array.isArray(docs) && docs.length === 1, docs.length);
  check("payload doc lengkap", docs[0]?.namaInsertKit === "Kit A" && docs[0]?.noLot === "IK-001" && docs[0]?.expiredDate === "2027-12-31" && docs[0]?.fileName === "kit-a.pdf" && docs[0]?.fileSize === 12345 && docs[0]?.ownerUsername === SA.username, docs[0]);
  check("createdDate ada", !!docs[0]?.createdDate, docs[0]);

  // kebersihan
  await db.insertKitDoc.deleteMany({});
  await db.settings.deleteMany({ where: { key: "sd_insertkit_formula" } });
  await db.lotQC.deleteMany({ where: { ownerUsername: OWNER } });
  await db.logActivity.deleteMany({ where: { username: OWNER } });

  console.log("\nHASIL: " + pass + " pass, " + fail + " fail");
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => { console.error("ERROR:", e); process.exit(1); });
