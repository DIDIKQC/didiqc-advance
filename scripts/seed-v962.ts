// v9.62 — seed data uji UI lokal (SQLite): akun admin + equipment + vendors + reagents
import { db } from "@/lib/db";

const rid = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

async function main() {
  // akun superadmin (idempotent)
  let admin = await db.users.findFirst({ where: { username: "admin" } });
  if (!admin) {
    admin = await db.users.create({
      data: {
        username: "admin",
        password: "didikqc123",
        fullName: "Administrator",
        email: "admin@didiqc.local",
        role: "superadmin",
        status: "active",
        approvedBy: "system",
        approvedDate: new Date(),
        expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        imgAnalAccess: true,
      },
    });
    console.log("+ admin/didikqc123");
  }
  const owner = "admin";

  // cleanup data uji v962 lama milik admin
  await db.equipmentReagent.deleteMany({ where: { ownerUsername: owner, name: { startsWith: "[v962]" } } });
  await db.equipmentVendor.deleteMany({ where: { ownerUsername: owner, name: { startsWith: "[v962]" } } });
  await db.equipment.deleteMany({ where: { ownerUsername: owner, equipmentId: { startsWith: "EQ-2026-96" } } });

  // vendors
  for (const n of ["[v962] PT Kimia Farma", "[v962] PT DiaSys Indonesia", "[v962] CV Lab Nusantara"]) {
    await db.equipmentVendor.create({ data: { id: rid("EQVND"), ownerUsername: owner, name: n, category: "Supplier" } });
  }
  console.log("+ 3 vendors");

  // equipment dgn status kepemilikan beragam
  const eq1 = await db.equipment.create({
    data: { id: rid("EQ"), equipmentId: "EQ-2026-961", nama: "[v962] Chemistry Analyzer", status: "active", ownershipStatus: "KSO", ksoStartDate: "2026-01-01", ksoEndDate: "2027-12-31", ownerUsername: owner },
  });
  const eq2 = await db.equipment.create({
    data: { id: rid("EQ"), equipmentId: "EQ-2026-962", nama: "[v962] Hematology Analyzer", status: "active", ownershipStatus: "Milik Sendiri", ownerUsername: owner },
  });
  console.log("+ 2 equipment");

  // reagents — beberapa variasi
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = "2027-12-31";
  const rows: any[] = [
    { equipmentId: eq1.id, name: "[v962] Reagen Glukosa GOD-PAP", lotNo: "GLU-962-01", expiryDate: nextYear, quantity: "2", unit: "Box", ownershipStatus: eq1.ownershipStatus, price: 1000000, testCount: 500, vendor: "[v962] PT Kimia Farma", costPerTest: 2000, supportInfra: 250000, recommendedTariff: 3200, notes: "kalibrasi tiap lot baru" },
    { equipmentId: eq1.id, name: "[v962] Reagen Kreatinin Jaffe", lotNo: "CRE-962-02", expiryDate: "2026-01-01", quantity: "1", unit: "Vial", ownershipStatus: eq1.ownershipStatus, price: 750000, testCount: 300, vendor: "[v962] PT DiaSys Indonesia", costPerTest: 2500, supportInfra: null, recommendedTariff: 3200, notes: null },
    { equipmentId: eq2.id, name: "[v962] Diluent Hematology", lotNo: "DIL-962-03", expiryDate: nextYear, quantity: "5", unit: "Botol", ownershipStatus: eq2.ownershipStatus, price: 450000, testCount: 1000, vendor: "[v962] CV Lab Nusantara", costPerTest: 450, supportInfra: 100000, recommendedTariff: 700, notes: "simpan 2-8 C" },
    { equipmentId: eq2.id, name: "[v962] Reagen Legacy (tanpa biaya)", lotNo: "LEG-962-04", expiryDate: nextYear, quantity: "3", unit: "Pack", ownershipStatus: eq2.ownershipStatus, price: null, testCount: null, vendor: null, costPerTest: null, supportInfra: null, recommendedTariff: null, notes: "data lama" },
  ];
  for (const r of rows) {
    await db.equipmentReagent.create({ data: { id: rid("EQRGT"), ownerUsername: owner, ...r } });
  }
  console.log("+ 4 reagents (incl. 1 expired & 1 legacy)");
  const c = await db.equipmentReagent.count({ where: { ownerUsername: owner } });
  console.log("total reagents admin:", c);
  await db.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
