// ============================================================
// v9.59 — E2E test lokal (SQLite) untuk kolom LIHAT/EDIT/HAPUS
// tabel "Daftar File Insert Kit QC":
//   1. updateInsertKitDoc: guard superadmin asli (user & password
//      tambahan ditolak), validasi id/nama/noLot/fileUrl, update
//      metadata tanpa ganti file (PDF lama dipertahankan), update
//      dengan file baru (fileUrl/fileName/fileSize berganti),
//      kosongkan expiredDate → null.
//   2. deleteInsertKitDoc: guard superadmin asli, id tidak dikenal
//      ditolak, record terhapus dari DB (file fisik R2: pembersihan
//      best-effort — tanpa env R2 lokal hanya di-log, tidak gagal).
//   3. getInsertKitDocs: daftar tetap terbaca semua akun.
// Jalankan: bun scripts/test-insertkit-v959.ts  (schema sementara SQLite)
// ============================================================
import { db } from "@/lib/db";
import {
  saveInsertKitDoc,
  getInsertKitDocs,
  updateInsertKitDoc,
  deleteInsertKitDoc,
} from "@/lib/backend/insertkit";
import type { SessionData } from "@/lib/session";

const OWNER = "testowner_v959";
const OK_URL =
  "/api/files/file_image_didiqc/" +
  OWNER +
  "/insertkit/20260101-000000-abc123-kit.pdf";
const OK_URL2 =
  "/api/files/file_image_didiqc/" +
  OWNER +
  "/insertkit/20260102-000000-def456-kit2.pdf";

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

let pass = 0,
  fail = 0;
function check(name: string, cond: boolean, extra?: any) {
  if (cond) {
    pass++;
    console.log("PASS:", name);
  } else {
    fail++;
    console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra) : "");
  }
}

async function main() {
  // bersihkan sisa uji (idempotent)
  await db.insertKitDoc.deleteMany({});
  await db.logActivity.deleteMany({ where: { username: OWNER } });

  // ---------- seed: 1 dokumen via saveInsertKitDoc ----------
  console.log("\n== seed saveInsertKitDoc ==");
  const rs = await saveInsertKitDoc(
    [
      {
        namaInsertKit: "Kit A",
        noLot: "LOT959A",
        expiredDate: "2027-06-30",
        fileUrl: OK_URL,
        fileName: "kit-a.pdf",
        fileSize: 12345,
      },
    ],
    SA
  );
  check("seed save ok", rs.ok === true, rs);
  const seedId = String((rs as any).id || "");

  // ---------- 1. updateInsertKitDoc — guards ----------
  console.log("\n== 1. updateInsertKitDoc guards ==");
  const u1 = await updateInsertKitDoc(
    [{ id: seedId, namaInsertKit: "Kit A2", noLot: "LOT959A" }],
    USER
  );
  check("user ditolak", u1.ok === false, u1);
  const u2 = await updateInsertKitDoc(
    [{ id: seedId, namaInsertKit: "Kit A2", noLot: "LOT959A" }],
    SECONDARY
  );
  check("password tambahan ditolak", u2.ok === false, u2);
  const u3 = await updateInsertKitDoc(
    [{ id: "INSKIT_TIDAKADA", namaInsertKit: "X", noLot: "Y" }],
    SA
  );
  check("id tidak dikenal ditolak", u3.ok === false, u3);
  const u4 = await updateInsertKitDoc(
    [{ id: seedId, namaInsertKit: "", noLot: "LOT959A" }],
    SA
  );
  check("nama kosong ditolak", u4.ok === false, u4);
  const u5 = await updateInsertKitDoc(
    [{ id: seedId, namaInsertKit: "Kit A2", noLot: "" }],
    SA
  );
  check("noLot kosong ditolak", u5.ok === false, u5);
  const u6 = await updateInsertKitDoc(
    [
      {
        id: seedId,
        namaInsertKit: "Kit A2",
        noLot: "LOT959A",
        fileUrl: "/api/files/file_image_didiqc/x/lain/evil.pdf",
      },
    ],
    SA
  );
  check("fileUrl di luar folder insertkit ditolak", u6.ok === false, u6);
  const u7 = await updateInsertKitDoc([{ id: "", namaInsertKit: "X", noLot: "Y" }], SA);
  check("id kosong ditolak", u7.ok === false, u7);

  // ---------- 2. updateInsertKitDoc — tanpa ganti file ----------
  console.log("\n== 2. update metadata tanpa ganti file ==");
  const u8 = await updateInsertKitDoc(
    [
      {
        id: seedId,
        namaInsertKit: "Kit A Update",
        noLot: "LOT959B",
        expiredDate: "2028-01-15",
      },
    ],
    SA
  );
  check("update metadata ok", u8.ok === true, u8);
  let row = await db.insertKitDoc.findUnique({ where: { id: seedId } });
  check("namaInsertKit berubah", row?.namaInsertKit === "Kit A Update", row);
  check("noLot berubah", row?.noLot === "LOT959B", row);
  check("expiredDate berubah", row?.expiredDate === "2028-01-15", row);
  check("fileUrl lama DIPERTAHANKAN", row?.fileUrl === OK_URL, row?.fileUrl);
  check("fileName lama dipertahankan", row?.fileName === "kit-a.pdf", row);
  check("fileSize lama dipertahankan", row?.fileSize === 12345, row);

  // ---------- 3. update dengan file baru ----------
  console.log("\n== 3. update dengan ganti file PDF ==");
  const u9 = await updateInsertKitDoc(
    [
      {
        id: seedId,
        namaInsertKit: "Kit A Update",
        noLot: "LOT959B",
        expiredDate: "",
        fileUrl: OK_URL2,
        fileName: "kit-b.pdf",
        fileSize: 54321,
      },
    ],
    SA
  );
  check("update ganti file ok", u9.ok === true, u9);
  row = await db.insertKitDoc.findUnique({ where: { id: seedId } });
  check("fileUrl baru", row?.fileUrl === OK_URL2, row?.fileUrl);
  check("fileName baru", row?.fileName === "kit-b.pdf", row);
  check("fileSize baru", row?.fileSize === 54321, row);
  check("expiredDate kosong → null", row?.expiredDate === null, row);

  // ---------- 4. getInsertKitDocs tetap terbaca ----------
  console.log("\n== 4. getInsertKitDocs semua akun ==");
  const listSA = (await getInsertKitDocs([OWNER, "superadmin"], SA)) as any[];
  check("superadmin lihat 1 dok", listSA.length === 1, listSA.length);
  const listUser = (await getInsertKitDocs([OWNER, "user"], USER)) as any[];
  check("user biasa lihat 1 dok", listUser.length === 1, listUser.length);
  check(
    "payload field lengkap",
    listUser[0] &&
      listUser[0].id === seedId &&
      listUser[0].namaInsertKit === "Kit A Update" &&
      listUser[0].noLot === "LOT959B" &&
      listUser[0].ownerUsername === OWNER,
    listUser[0]
  );

  // ---------- 5. deleteInsertKitDoc ----------
  console.log("\n== 5. deleteInsertKitDoc ==");
  const d1 = await deleteInsertKitDoc([{ id: seedId }], USER);
  check("user ditolak hapus", d1.ok === false, d1);
  const d2 = await deleteInsertKitDoc([{ id: seedId }], SECONDARY);
  check("password tambahan ditolak hapus", d2.ok === false, d2);
  const d3 = await deleteInsertKitDoc([{ id: "INSKIT_TIDAKADA" }], SA);
  check("id tidak dikenal ditolak hapus", d3.ok === false, d3);
  const d4 = await deleteInsertKitDoc([{ id: "" }], SA);
  check("id kosong ditolak hapus", d4.ok === false, d4);
  const d5 = await deleteInsertKitDoc([{ id: seedId }], SA);
  check("superadmin hapus ok", d5.ok === true, d5);
  const after = await db.insertKitDoc.findUnique({ where: { id: seedId } });
  check("record hilang dari DB", after === null, after);
  const listFinal = (await getInsertKitDocs([OWNER, "superadmin"], SA)) as any[];
  check("daftar kini kosong", listFinal.length === 0, listFinal.length);

  // log activity — catatan: logA hanya mencatat aksi edit/hapus
  // (whitelist penghematan penyimpanan yang sudah ada sebelumnya),
  // sehingga ADD_INSERTKIT memang tidak di-log oleh desain aplikasi.
  const logs = await db.logActivity.findMany({
    where: { username: OWNER },
    orderBy: { timestamp: "asc" },
  });
  const actions = logs.map((l) => l.action);
  check("logA EDIT_INSERTKIT tercatat", actions.includes("EDIT_INSERTKIT"), actions);
  check("logA DEL_INSERTKIT tercatat", actions.includes("DEL_INSERTKIT"), actions);

  // ---------- cleanup ----------
  await db.insertKitDoc.deleteMany({});
  await db.logActivity.deleteMany({ where: { username: OWNER } });

  console.log("\n========================");
  console.log("PASS=" + pass + " FAIL=" + fail);
  if (fail > 0) process.exit(1);
  process.exit(0);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
