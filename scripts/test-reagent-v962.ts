// ============================================================
// v9.62 — E2E test lokal (SQLite) untuk kolom biaya & tarif Reagents:
//   saveEquipmentReagent / getEquipmentReagent / calcReagentTariff
//   1. cost/tes & rekomendasi tarif dihitung SERVER-SIDE (payload ikut
//      diabaikan/dihitung ulang) — rumus cost-plus margin 25% ceil Rp100.
//   2. ownershipStatus otomatis dari alat (Master Equipment) — payload
//      kepemilikan dari client TIDAK dipercaya.
//   3. Validasi: harga & jumlah tes harus keduanya terisi / keduanya kosong;
//      testCount > 0; nilai tidak negatif.
//   4. Akses: alat milik owner lain → ditolak.
// Jalankan: bun scripts/test-reagent-v962.ts  (schema sementara SQLite)
// ============================================================
import { db } from "@/lib/db";
import { saveEquipmentReagent, getEquipmentReagents, calcReagentTariff } from "@/lib/backend/equipment";
import type { SessionData } from "@/lib/session";

function mkSession(o: Partial<SessionData> = {}): SessionData {
  return {
    username: o.username || "sa_v962",
    role: o.role || "superadmin",
    fullName: o.fullName || "Super Admin",
    imgAnalAccess: false,
    isSecondary: o.isSecondary || false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}
const SA = mkSession({ username: "sa_v962", role: "superadmin" });
const OTHER = mkSession({ username: "other_v962", role: "user" });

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
  await db.equipmentReagent.deleteMany({ where: { ownerUsername: { endsWith: "_v962" } } });
  await db.equipment.deleteMany({ where: { ownerUsername: { endsWith: "_v962" } } });

  // ---------- unit: calcReagentTariff ----------
  let c = calcReagentTariff(1000000, 500, 250000);
  check("calc: cost/tes = 1.000.000/500 = 2000", c.costPerTest === 2000, c);
  check("calc: tarif = (2000+500)*1.25=3125 → ceil ke 3200", c.recommendedTariff === 3200, c);

  c = calcReagentTariff(750000, 300, null);
  check("calc: tanpa prasarana → infraPer=0, tarif (2500*1.25)=3125→3200", c.costPerTest === 2500 && c.recommendedTariff === 3200, c);

  c = calcReagentTariff(333, 7, 0);
  check("calc: infra 0 → tarif ceil(47.571*1.25/100)*100", c.costPerTest !== null && c.recommendedTariff === Math.ceil((333 / 7) * 1.25 / 100) * 100, c);

  c = calcReagentTariff(null, 100, 5000);
  check("calc: harga kosong → cost & tarif null", c.costPerTest === null && c.recommendedTariff === null, c);

  c = calcReagentTariff(1000, 0, 0);
  check("calc: jumlah tes 0 → cost & tarif null", c.costPerTest === null && c.recommendedTariff === null, c);

  // ---------- seed: 2 equipment (owner beda) ----------
  const eqMain = await db.equipment.create({
    data: {
      id: "EQ_v962_main",
      equipmentId: "EQ-2026-962",
      nama: "Alat Uji v962",
      status: "active",
      ownershipStatus: "KSO",
      ksoStartDate: "2026-01-01",
      ksoEndDate: "2027-12-31",
      ownerUsername: "sa_v962",
    },
  });
  const eqOther = await db.equipment.create({
    data: {
      id: "EQ_v962_other",
      equipmentId: "EQ-2026-963",
      nama: "Alat Uji Owner Lain",
      status: "active",
      ownershipStatus: "Milik Sendiri",
      ownerUsername: "other_v962",
    },
  });

  // ---------- save: create dgn semua kolom baru ----------
  const save1 = await saveEquipmentReagent(
    [
      {
        equipmentId: "EQ_v962_main",
        name: "Reagen Glukosa",
        lotNo: "LOT-962",
        expiryDate: "2027-06-30",
        quantity: "2",
        unit: "Box",
        notes: "uji v962",
        price: "1000000",
        testCount: "500",
        vendor: "PT Kimia Farma",
        supportInfra: "250000",
        // payload manipulasi — HARUS diabaikan server:
        ownershipStatus: "APBN",
        costPerTest: 1,
        recommendedTariff: 999999,
      },
      "sa_v962",
      "superadmin",
      "sa_v962",
    ],
    SA
  );
  check("save create: ok", save1.ok === true, save1);
  const r1 = (save1 as any).reagent;
  check("save create: ownershipStatus AUTO dari alat = KSO (payload APBN diabaikan)", r1.ownershipStatus === "KSO", r1.ownershipStatus);
  check("save create: costPerTest = 2000 (server, payload 1 diabaikan)", r1.costPerTest === 2000, r1.costPerTest);
  check("save create: recommendedTariff = 3200 (server, payload 999999 diabaikan)", r1.recommendedTariff === 3200, r1.recommendedTariff);
  check("save create: price tersimpan", r1.price === 1000000, r1.price);
  check("save create: testCount tersimpan", r1.testCount === 500, r1.testCount);
  check("save create: vendor tersimpan", r1.vendor === "PT Kimia Farma", r1.vendor);
  check("save create: supportInfra tersimpan", r1.supportInfra === 250000, r1.supportInfra);

  // ---------- save: hanya harga+tes (tanpa prasarana) ----------
  const save2 = await saveEquipmentReagent(
    [
      { equipmentId: "EQ_v962_main", name: "Reagen Kreatinin", unit: "Vial", price: 750000, testCount: 300 },
      "sa_v962",
      "superadmin",
      "sa_v962",
    ],
    SA
  );
  const r2 = (save2 as any).reagent;
  check("save tanpa prasarana: ok + tarif 3200", save2.ok === true && r2.recommendedTariff === 3200 && r2.costPerTest === 2500, r2);

  // ---------- save: tanpa harga & tes (kolom opsional) ----------
  const save3 = await saveEquipmentReagent(
    [
      { equipmentId: "EQ_v962_main", name: "Reagen Legacy", unit: "Pack" },
      "sa_v962",
      "superadmin",
      "sa_v962",
    ],
    SA
  );
  const r3 = (save3 as any).reagent;
  check("save tanpa harga/tes: ok + cost/tarif null", save3.ok === true && r3.costPerTest === null && r3.recommendedTariff === null, r3);

  // ---------- validasi ----------
  const v1 = await saveEquipmentReagent([{ equipmentId: "EQ_v962_main", name: "X", price: 1000 }, "sa_v962", "superadmin", "sa_v962"], SA);
  check("validasi: harga tanpa jumlah tes ditolak", v1.ok === false && /keduanya/.test((v1 as any).msg || ""), v1);
  const v2 = await saveEquipmentReagent([{ equipmentId: "EQ_v962_main", name: "X", testCount: 100 }, "sa_v962", "superadmin", "sa_v962"], SA);
  check("validasi: jumlah tes tanpa harga ditolak", v2.ok === false && /keduanya/.test((v2 as any).msg || ""), v2);
  const v3 = await saveEquipmentReagent([{ equipmentId: "EQ_v962_main", name: "X", price: -5, testCount: 10 }, "sa_v962", "superadmin", "sa_v962"], SA);
  check("validasi: harga negatif ditolak", v3.ok === false && /negatif/.test((v3 as any).msg || ""), v3);
  const v4 = await saveEquipmentReagent([{ equipmentId: "EQ_v962_main", name: "X", price: 100, testCount: 0 }, "sa_v962", "superadmin", "sa_v962"], SA);
  check("validasi: jumlah tes 0 ditolak", v4.ok === false && /lebih dari 0/.test((v4 as any).msg || ""), v4);
  const v5 = await saveEquipmentReagent([{ equipmentId: "EQ_v962_main", name: "X", price: 100, testCount: 10, supportInfra: -1 }, "sa_v962", "superadmin", "sa_v962"], SA);
  check("validasi: prasarana negatif ditolak", v5.ok === false && /negatif/.test((v5 as any).msg || ""), v5);

  // ---------- akses: alat milik owner lain ----------
  const v6 = await saveEquipmentReagent([{ equipmentId: "EQ_v962_other", name: "Hack" }, "sa_v962", "superadmin", "sa_v962"], SA);
  check("akses: alat owner lain ditolak", v6.ok === false && /ditolak/.test((v6 as any).msg || ""), v6);

  // ---------- update (payload.id) ----------
  const upd = await saveEquipmentReagent(
    [
      { id: r1.id, equipmentId: "EQ_v962_main", name: "Reagen Glukosa EDIT", unit: "Box", price: 1200000, testCount: 600, vendor: "PT Vendor Baru", supportInfra: 300000 },
      "sa_v962",
      "superadmin",
      "sa_v962",
    ],
    SA
  );
  const rU = (upd as any).reagent;
  check("update: ok + nama berubah", upd.ok === true && rU.name === "Reagen Glukosa EDIT", rU);
  check("update: tarif dihitung ulang = (1200000/600 + 300000/600)*1.25 → ceil(3125)=3200", rU.costPerTest === 2000 && rU.recommendedTariff === 3200, rU);
  check("update: vendor berubah", rU.vendor === "PT Vendor Baru", rU.vendor);

  // ---------- getEquipmentReagents: kolom baru terbaca ----------
  const rows = (await getEquipmentReagents(["", "sa_v962", "superadmin"], SA)) as any[];
  check("get: 3 baris", rows.length === 3, rows.length);
  const g1 = rows.find((x) => x.id === rU.id);
  check("get: field baru lengkap (ownershipStatus/price/testCount/vendor/costPerTest/supportInfra/recommendedTariff)", !!g1 && g1.ownershipStatus === "KSO" && g1.price === 1200000 && g1.testCount === 600 && g1.vendor === "PT Vendor Baru" && g1.costPerTest === 2000 && g1.supportInfra === 300000 && g1.recommendedTariff === 3200, g1);
  const g3 = rows.find((x) => x.id === r3.id);
  check("get: baris tanpa harga → costPerTest null & ownershipStatus tetap AUTO dari alat (KSO)", g3 && g3.costPerTest === null && g3.recommendedTariff === null && g3.ownershipStatus === "KSO", g3);

  // ---------- owner scoping ----------
  const rowsOther = (await getEquipmentReagents(["", "other_v962", "user"], OTHER)) as any[];
  check("get: owner lain tidak melihat data sa_v962", rowsOther.length === 0, rowsOther.length);

  console.log(`\n=== HASIL: ${pass} PASS, ${fail} FAIL ===`);
  await db.$disconnect();
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
