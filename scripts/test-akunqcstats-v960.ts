// ============================================================
// v9.60 — E2E test lokal (SQLite) untuk RPC getAkunQCStats
// (Tabel "Informasi Akun & Input QC" di bawah kartu Akun Online):
//   1. Guard: session null / role user / superadmin password tambahan
//      (isSecondary) ditolak; superadmin asli diizinkan.
//   2. Data: hanya akun berstatus active yang tampil; startDate =
//      approvedDate (fallback createdDate); todayCount = input QC
//      tanggal hari ini per ownerUsername; totalCount = seluruh
//      input QC per ownerUsername; akun pending & datanya tidak
//      bocor ke daftar/angka.
// Jalankan: bun scripts/test-akunqcstats-v960.ts  (schema sementara SQLite)
// ============================================================
import { db } from "@/lib/db";
import { getAkunQCStats } from "@/lib/backend/users";
import { dateToISO } from "@/lib/utils-server";
import type { SessionData } from "@/lib/session";

function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || "sa_v960",
    role: o.role || "superadmin",
    fullName: o.fullName || "Super Admin",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ username: "sa_v960", role: "superadmin" });
const USER = mkSession({ username: "usr_v960", role: "user" });
const SECONDARY = mkSession({
  username: "sec_v960",
  role: "superadmin",
  isSecondary: true,
});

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
  // ---------- cleanup (idempotent) ----------
  await db.inputQC.deleteMany({ where: { ownerUsername: { endsWith: "_v960" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v960" } } });

  // ---------- seed users ----------
  const now = new Date();
  const approvedSA = new Date(now.getTime() - 820 * 86400000); // ~2 thn 3 bln lalu
  const createdSA = new Date(approvedSA.getTime() + 3600000);
  const approvedUsr = new Date(now.getTime() - 40 * 86400000); // 40 hari lalu
  const createdUsr = new Date(now.getTime() - 45 * 86400000); // 45 hari lalu
  await db.users.createMany({
    data: [
      {
        username: "sa_v960",
        password: "x",
        fullName: "Super Admin V960",
        role: "superadmin",
        status: "active",
        approvedDate: approvedSA,
        createdDate: createdSA,
      },
      {
        username: "usr_v960",
        password: "x",
        fullName: "User V960",
        role: "user",
        status: "active",
        approvedDate: approvedUsr,
        createdDate: createdUsr,
      },
      {
        username: "pend_v960",
        password: "x",
        fullName: "Pending V960",
        role: "user",
        status: "pending",
        approvedDate: null,
        createdDate: new Date(now.getTime() - 10 * 86400000),
      },
    ],
  });

  // ---------- seed inputQC ----------
  const todayStr = dateToISO(now) as string;
  const oldStr = dateToISO(new Date(now.getTime() - 5 * 86400000)) as string;
  const row = (owner: string, tanggal: string, n: string) => ({
    id: "QC_v960_" + owner + "_" + n,
    paramID: "PAR_v960",
    lotID: "LOT_v960",
    parameter: "PARAMETER UJI",
    noLot: "LOT960",
    namaAlat: "ALAT UJI",
    tanggal: tanggal,
    inputBy: owner,
    ownerUsername: owner,
  });
  await db.inputQC.createMany({
    data: [
      row("sa_v960", todayStr, "a"),
      row("sa_v960", todayStr, "b"),
      row("sa_v960", oldStr, "c"),
      row("sa_v960", oldStr, "d"),
      row("sa_v960", oldStr, "e"),
      row("usr_v960", todayStr, "f"),
      row("usr_v960", oldStr, "g"),
      row("usr_v960", oldStr, "h"),
      row("usr_v960", oldStr, "i"),
      row("usr_v960", oldStr, "j"),
      row("pend_v960", todayStr, "k"),
    ],
  });

  // ---------- guard tests ----------
  console.log("\n== guard ==");
  const rNull = await getAkunQCStats([], null);
  check("session null ditolak", rNull.ok === false);
  const rUser = await getAkunQCStats([], USER);
  check("role user ditolak", rUser.ok === false);
  const rSec = await getAkunQCStats([], SECONDARY);
  check("password tambahan (isSecondary) ditolak", rSec.ok === false);

  // ---------- data tests ----------
  console.log("\n== data ==");
  const r = await getAkunQCStats([], SA);
  check("superadmin asli ok", r.ok === true, r);
  const list = r.ok ? r.data : [];
  check("hanya 2 akun aktif (pending tidak tampil)", list.length === 2, list);
  check("urutan no 1 = sa_v960 (createdDate terlama)", list[0] && list[0].username === "sa_v960", list[0]);
  check("urutan no 2 = usr_v960", list[1] && list[1].username === "usr_v960", list[1]);

  const sa = list[0] as any;
  const usr = list[1] as any;
  check("sa: todayCount=2", sa.todayCount === 2, sa);
  check("sa: totalCount=5", sa.totalCount === 5, sa);
  check("sa: startDate == approvedDate (YYYY-MM-DD cocok)", sa.startDate.slice(0, 10) === dateToISO(approvedSA), { got: sa.startDate, want: dateToISO(approvedSA) });
  check("usr: startDate pakai approvedDate (bukan createdDate)", usr.startDate.slice(0, 10) === dateToISO(approvedUsr) && usr.startDate.slice(0, 10) !== dateToISO(createdUsr), { got: usr.startDate });
  check("usr: todayCount=1", usr.todayCount === 1, usr);
  check("usr: totalCount=5", usr.totalCount === 5, usr);
  check("role tersedia", sa.role === "superadmin" && usr.role === "user");
  check("fullName tersedia", sa.fullName === "Super Admin V960");

  // ---------- fallback: user aktif tanpa approvedDate ----------
  await db.users.update({ where: { username: "usr_v960" }, data: { approvedDate: null } });
  const r2 = await getAkunQCStats([], SA);
  const list2 = r2.ok ? r2.data : [];
  const usr2 = (list2 as any[]).find((u) => u.username === "usr_v960");
  check("fallback startDate = createdDate saat approvedDate kosong", !!usr2 && usr2.startDate.slice(0, 10) === dateToISO(createdUsr), usr2);

  // ---------- cleanup lagi ----------
  await db.inputQC.deleteMany({ where: { ownerUsername: { endsWith: "_v960" } } });
  await db.users.deleteMany({ where: { username: { endsWith: "_v960" } } });

  console.log(`\n=== RESULT: ${pass} PASS, ${fail} FAIL ===`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
