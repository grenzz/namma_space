import sqlite3, sys
db = sqlite3.connect(sys.argv[1])
names = dict(db.execute("select image_id, name from images"))
ids = sorted(names, key=lambda i: names[i])
inl = {}
for pid, rows in db.execute("select pair_id, rows from two_view_geometries"):
    inl[(pid // 2147483647, pid % 2147483647)] = rows
bad = 0
for a, b in zip(ids, ids[1:]):
    n = inl.get((a, b), 0)
    if n < 30:
        bad += 1
        print(f"{names[a]} -> {names[b]}: {n}")
print(f"{bad} weak consecutive pairs of {len(ids)-1}")