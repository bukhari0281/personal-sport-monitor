"""Huawei export -> SQL that adds zoneSec {easy, moderate, threshold} (seconds) to existing run sessions.
Usage: python3 scripts/hr_zones.py "<Motion path detail data folder>" > zona-hr.sql
Zones (max HR ~190): easy < 148, moderate 148-162, threshold >= 163. Gaps between samples are capped at 15 s."""
import glob, json, sys

EASY_MAX, MOD_MAX, GAP_CAP_MS = 148, 163, 15000

def zones(detail):
    pts = []
    for line in detail.split("\n"):
        if line.startswith("tp=h-r;"):
            kv = dict(p.split("=", 1) for p in line.split(";") if "=" in p)
            pts.append((int(kv["k"]), int(kv["v"])))
    pts.sort()
    z = {"easy": 0, "moderate": 0, "threshold": 0}
    for i, (t, hr) in enumerate(pts):
        gap = min(pts[i + 1][0] - t, GAP_CAP_MS) if i + 1 < len(pts) else 5000
        if hr <= 0:
            continue
        z["easy" if hr < EASY_MAX else "moderate" if hr < MOD_MAX else "threshold"] += gap // 1000
    return z

def main(folder):
    out = ["-- zona HR per lari: tambah zoneSec ke data jsonb (tidak menghapus apa pun)", "begin;"]
    n = 0
    for f in sorted(glob.glob(f"{folder}/*.json")):
        for r in json.load(open(f, encoding="utf-8")):
            if str(r.get("subType")) != "4" or "tp=h-r" not in r.get("detailData", ""):
                continue
            z = zones(r["detailData"])
            if sum(z.values()) < 300:  # less than 5 min of HR: not a usable run
                continue
            sec = int(r["startTime"]) / 1000
            out.append(
                "update public.sessions set data = data || "
                f"'{{\"zoneSec\":{json.dumps(z, separators=(',', ':'))}}}'::jsonb "
                f"where type = 'run' and abs(extract(epoch from occurred_at) - {sec}) < 90;"
            )
            n += 1
    out.append("commit;")
    print("\n".join(out))
    print(f"{n} lari", file=sys.stderr)

if __name__ == "__main__":
    main(sys.argv[1])
