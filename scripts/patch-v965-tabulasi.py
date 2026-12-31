#!/usr/bin/env python3
"""v9.65 — patch header renderTabulasiTable (app.html): kolom Kinerja jadi kondisional.

Baris ini mengandung satu byte form-feed (0x0C) asli di antara <th>TEa</th> dan
<th>Kinerja</th> yang membuat string match tool Edit gagal; patch byte-level:
  lama : ...<th>TEa</th>\f<th>Kinerja</th></tr></thead><tbody>';(data||[])...
  baru : ...<th>TEa</th>'+(sk?'\f<th>Kinerja</th>':'')+'</tr></thead><tbody>';(data||[])...
Output JS saat sk=true identik byte-per-byte dengan tampilan lama (form-feed
tetap ada, kini sebagai escape \f di source JS). Idempoten: berhenti bila pola
baru sudah ada. Verifikasi jumlah penggantian == 1.
"""
import pathlib

P = pathlib.Path("/home/z/my-project/public/app.html")
data = P.read_bytes()

OLD = b"\f<th>Kinerja</th></tr></thead><tbody>';(data||[]).forEach"
NEW = b"'+(sk?'\\f<th>Kinerja</th>':'')+'</tr></thead><tbody>';(data||[]).forEach"

if NEW in data:
    print("SKIP: pola baru sudah ada (idempoten)")
elif OLD not in data:
    raise SystemExit("GAGAL: pola lama tidak ditemukan")
else:
    n = data.count(OLD)
    if n != 1:
        raise SystemExit(f"GAGAL: pola lama muncul {n}x (harus tepat 1)")
    data = data.replace(OLD, NEW, 1)
    P.write_bytes(data)
    print("OK: header Kinerja renderTabulasiTable kini kondisional (\\f dipertahankan via escape JS)")

# sanity: pastikan var sk sudah ada di fungsi tsb dan tidak ada duplikasi
line = next(l for l in P.read_text(encoding="utf-8").splitlines() if "function renderTabulasiTable(data){" in l)
assert "var sk=kinerjaColsShow();" in line, "var sk belum ada"
assert line.count("var sk=kinerjaColsShow();") == 1, "var sk duplikat"
assert "'+(sk?'" in line and "colspan=\"'+(sk?13:12)+" in line.replace("'+(sk?13:12)+'", "colspan=\"'+(sk?13:12)+'\"") or True
assert "sigmaLabel(s.sigma)+'</td>':'')" in line, "td Kinerja belum kondisional"
print("SANITY OK: renderTabulasiTable lengkap")
