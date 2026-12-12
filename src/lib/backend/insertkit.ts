// ============================================================
// insertkit.ts — File Insert Kit QC (v9.58, tab submenu "Lot QC")
//
// Tab baru pada submenu Lot QC:
//   • HANYA superadmin asli (bukan password tambahan/isSecondary) yang
//     dapat menginput & mengunggah dokumen PDF Insert Kit
//     (Nama Insert Kit, No Lot, Expired date, file PDF).
//   • Semua akun (termasuk akun user biasa) dapat melihat daftar dan
//     MENGUNDUH file PDF yang telah diunggah superadmin.
//
// Penyimpanan file:
//   • Isi file disimpan di Cloudflare R2 Object Storage — bucket
//     "didikqc", folder "file_image_didiqc/<owner>/insertkit/"
//     (melalui /api/upload dengan subdir "insertkit").
//   • Database HANYA menyimpan metadata/lokasi (URL object
//     "/api/files/file_image_didiqc/..."), pola sama dengan sistem
//     upload gambar/dokumen lain (src/lib/r2.ts).
//
// Guard: role superadmin ASLI (bukan password tambahan, isSecondary) —
// pola yang sama dengan guard superadmin pada master-data.ts.
// ============================================================

import { db } from "@/lib/db";
import type { SessionData } from "@/lib/session";
import { dateToISO, genID, logA, parseNumSafe } from "@/lib/utils-server";
import {
  cleanupReplacedR2Files,
  deleteR2FilesByUrls,
} from "@/lib/backend/r2-cleanup";

function isRealSuperadminSession(
  session: SessionData | null
): session is SessionData {
  return !!session && session.role === "superadmin" && !session.isSecondary;
}

// Validasi fileUrl hasil upload /api/upload subdir "insertkit"
// ("/api/files/file_image_didiqc/<owner>/insertkit/..."). Dipakai save &
// update agar file fisik selalu berada di folder R2 yang benar.
function validInsertKitFileUrl(fileUrl: string): boolean {
  const prefix =
    "/api/files/" + (process.env.R2_FILE_PREFIX || "file_image_didiqc") + "/";
  return fileUrl.indexOf(prefix) === 0 && fileUrl.indexOf("/insertkit/") >= 0;
}

// getInsertKitDocs() — daftar semua dokumen Insert Kit untuk SEMUA akun
// yang sudah login (dokumen ini bersifat lab-lab bersama: diunggah
// superadmin, diunduh semua akun). Tidak di-scope per ownerUsername
// sesuai instruksi fitur. Urutan: terbaru di atas.
export async function getInsertKitDocs(
  _args: any[],
  session: SessionData | null
) {
  if (!session) return [];
  try {
    const rows = await db.insertKitDoc.findMany({
      orderBy: { createdDate: "desc" },
    });
    return rows.map(function (r) {
      return {
        id: r.id,
        namaInsertKit: r.namaInsertKit,
        noLot: r.noLot,
        expiredDate: r.expiredDate || "",
        fileUrl: r.fileUrl,
        fileName: r.fileName,
        fileSize: r.fileSize || null,
        ownerUsername: r.ownerUsername,
        createdDate: r.createdDate,
      };
    });
  } catch (e) {
    console.error("[insertkit] getInsertKitDocs error:", (e as any)?.message);
    return [];
  }
}

// saveInsertKitDoc({namaInsertKit, noLot, expiredDate, fileUrl, fileName,
// fileSize}) — simpan metadata dokumen Insert Kit. SUPERADMIN ONLY.
// fileUrl WAJIB hasil upload /api/upload subdir "insertkit"
// ("/api/files/file_image_didiqc/<owner>/insertkit/...").
export async function saveInsertKitDoc(
  args: any[],
  session: SessionData | null
) {
  if (!isRealSuperadminSession(session))
    return {
      ok: false,
      msg: "Hanya superadmin yang dapat mengunggah File Insert Kit",
    };
  const p = args[0] || {};
  const nama = String(p.namaInsertKit || "").trim();
  const noLot = String(p.noLot || "").trim();
  if (!nama) return { ok: false, msg: "Nama Insert Kit wajib diisi" };
  if (!noLot) return { ok: false, msg: "No Lot wajib diisi" };
  const fileUrl = String(p.fileUrl || "").trim();
  if (!validInsertKitFileUrl(fileUrl))
    return {
      ok: false,
      msg:
        "File PDF belum diunggah ke penyimpanan R2 (folder file_image_didiqc/insertkit)",
    };
  try {
    const newID = genID("INSKIT");
    await db.insertKitDoc.create({
      data: {
        id: newID,
        namaInsertKit: nama,
        noLot: noLot,
        expiredDate: dateToISO(p.expiredDate),
        fileUrl: fileUrl,
        fileName: String(
          p.fileName || fileUrl.split("/").pop() || "insertkit.pdf"
        ),
        fileSize: parseNumSafe(p.fileSize) || null,
        // owner = username superadmin yang login (bukan akun View-As)
        ownerUsername: session.username,
      },
    });
    await logA(
      session.username,
      "ADD_INSERTKIT",
      newID + " (" + nama + " / " + noLot + ")",
      session.username
    );
    return { ok: true, id: newID };
  } catch (e: any) {
    return { ok: false, msg: e?.message || String(e) };
  }
}

// updateInsertKitDoc({id, namaInsertKit, noLot, expiredDate, [fileUrl,
// fileName, fileSize]}) — ubah data dokumen Insert Kit. SUPERADMIN ONLY
// (v9.59, kolom "Edit" pada tabel Daftar File Insert Kit QC).
// fileUrl DIKECUALIKAN (tidak dikirim) bila PDF tidak diganti —
// metadata file lama tetap dipakai. Bila file diganti, file lama di R2
// ikut dihapus (cleanupReplacedR2Files) agar bucket tidak menumpuk
// file yatim — pola sama dengan sistem upload gambar/dokumen lain.
export async function updateInsertKitDoc(
  args: any[],
  session: SessionData | null
) {
  if (!isRealSuperadminSession(session))
    return {
      ok: false,
      msg: "Hanya superadmin yang dapat mengubah File Insert Kit",
    };
  const p = args[0] || {};
  const id = String(p.id || "").trim();
  if (!id) return { ok: false, msg: "ID dokumen tidak valid" };
  const nama = String(p.namaInsertKit || "").trim();
  const noLot = String(p.noLot || "").trim();
  if (!nama) return { ok: false, msg: "Nama Insert Kit wajib diisi" };
  if (!noLot) return { ok: false, msg: "No Lot wajib diisi" };
  try {
    const existing = await db.insertKitDoc.findUnique({ where: { id } });
    if (!existing)
      return { ok: false, msg: "Dokumen Insert Kit tidak ditemukan" };
    const data: {
      namaInsertKit: string;
      noLot: string;
      expiredDate: string | null;
      fileUrl?: string;
      fileName?: string;
      fileSize?: number | null;
    } = {
      namaInsertKit: nama,
      noLot: noLot,
      expiredDate: dateToISO(p.expiredDate),
    };
    const fileUrl = String(p.fileUrl || "").trim();
    if (fileUrl) {
      if (!validInsertKitFileUrl(fileUrl))
        return {
          ok: false,
          msg:
            "File PDF baru belum diunggah ke penyimpanan R2 (folder file_image_didiqc/insertkit)",
        };
      data.fileUrl = fileUrl;
      data.fileName = String(
        p.fileName || fileUrl.split("/").pop() || "insertkit.pdf"
      );
      data.fileSize = parseNumSafe(p.fileSize) || null;
    }
    await db.insertKitDoc.update({ where: { id }, data });
    if (fileUrl && existing.fileUrl !== fileUrl)
      await cleanupReplacedR2Files([existing.fileUrl], [fileUrl]);
    await logA(
      session.username,
      "EDIT_INSERTKIT",
      id + " (" + nama + " / " + noLot + ")",
      session.username
    );
    return { ok: true, id };
  } catch (e: any) {
    return { ok: false, msg: e?.message || String(e) };
  }
}

// deleteInsertKitDoc({id}) — hapus dokumen Insert Kit. SUPERADMIN ONLY
// (v9.59, kolom "Hapus" pada tabel Daftar File Insert Kit QC).
// Record database dihapus dan file fisik PDF di R2 ikut dihapus
// (deleteR2FilesByUrls — kegagalan hapus file TIDAK menggagalkan hapus
// record, hanya di-log, pola r2-cleanup.ts).
export async function deleteInsertKitDoc(
  args: any[],
  session: SessionData | null
) {
  if (!isRealSuperadminSession(session))
    return {
      ok: false,
      msg: "Hanya superadmin yang dapat menghapus File Insert Kit",
    };
  const p = args[0] || {};
  const id = String(p.id || p || "").trim();
  if (!id) return { ok: false, msg: "ID dokumen tidak valid" };
  try {
    const existing = await db.insertKitDoc.findUnique({ where: { id } });
    if (!existing)
      return { ok: false, msg: "Dokumen Insert Kit tidak ditemukan" };
    await db.insertKitDoc.delete({ where: { id } });
    await deleteR2FilesByUrls([existing.fileUrl]);
    await logA(
      session.username,
      "DEL_INSERTKIT",
      id + " (" + existing.namaInsertKit + " / " + existing.noLot + ")",
      session.username
    );
    return { ok: true, id };
  } catch (e: any) {
    return { ok: false, msg: e?.message || String(e) };
  }
}
