# v9.64 — buat schema SQLite sementara utk E2E test backend (dipulihkan via git checkout)
import re

src = open("prisma/schema.prisma", encoding="utf-8").read()
out = src.replace('provider = "postgresql"', 'provider = "sqlite"')
out = out.replace('url      = env("DATABASE_URL")', 'url      = env("SQLITE_DATABASE_URL")')
out = out.replace(" @db.Text", "")
open("prisma/schema.prisma", "w", encoding="utf-8").write(out)
print("sqlite schema written:", out.count("@db.") == 0 and 'provider = "sqlite"' in out)
