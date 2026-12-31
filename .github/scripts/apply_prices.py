"""Applies a price request from an issue to data/*.json. Everything is validated; nothing in the issue is executed."""
import base64, json, os, re, sys

LIMIT = 1_000_000


def price(v, allow_none=True):
    if v is None and allow_none:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= LIMIT:
        raise ValueError("bad price")
    return v


def text(v, limit, required=False):
    if not isinstance(v, str) or len(v) > limit or (required and not v.strip()):
        raise ValueError("bad text")
    return v


def rows(c):
    return c["packages"] + c["addons"] + c["hourRates"]


def set_prices(c, items):
    for it in items:
        pid, value = it["id"], price(it["price"])
        row = next((r for r in rows(c) if r["id"] == pid), None)
        if row is None:
            if re.fullmatch(r"h-[A-Za-z0-9-]{1,60}", pid) and any(p["id"] == "p" + pid[1:] for p in c["packages"]):
                row = {"id": pid, "price": None}
                c["hourRates"].append(row)
            else:
                raise ValueError("unknown id")
        row["price"] = value
        c["overrides"][pid] = value


def set_item(c, it):
    kind, pid = it["kind"], it["id"]
    if kind not in ("package", "addon") or not re.fullmatch(("p" if kind == "package" else "a") + r"-[A-Za-z0-9-]{1,60}", pid):
        raise ValueError("bad item")
    clean = {"id": pid, "kind": kind, "name": text(it["name"], 160, True), "price": price(it["price"])}
    if kind == "package":
        services = [text(s, 400, True) for s in it["services"]]
        if not 1 <= len(services) <= 40 or not isinstance(it["city"], int) or not 0 <= it["city"] < len(c["cities"]):
            raise ValueError("bad package")
        hours = it.get("hours")
        if hours is not None and (isinstance(hours, bool) or not isinstance(hours, (int, float)) or not 1 <= hours <= 24):
            raise ValueError("bad hours")
        addon_ids = {a["id"] for a in c["addons"]}
        clean.update(city=it["city"], services=services, details="؛ ".join(services), hours=hours, drone=bool(it.get("drone")),
                     includedAddonIds=[a for a in it.get("includedAddonIds", []) if a in addon_ids],
                     subtitle=text(it.get("subtitle", ""), 300), broadcastHours=price(it.get("broadcastHours", 0) or 0, False))
    elif it.get("standalonePrice") is not None:
        clean["standalonePrice"] = price(it["standalonePrice"])
    target = c["packages"] if kind == "package" else c["addons"]
    old = next((r for r in target if r["id"] == pid), None)
    if old is None:
        target.append(clean)
    else:
        old.update(clean)


def set_podcasts(d, prices):
    known = {r["id"]: r for r in d["plans"] + d["services"]}
    for pid, v in prices.items():
        known[pid]["price"] = price(v, False)


def main():
    out = open(os.environ["GITHUB_OUTPUT"], "a")
    body = json.load(open(os.environ["GITHUB_EVENT_PATH"], encoding="utf8"))["issue"].get("body") or ""
    saved = re.search(r"```imora-data\s+([A-Za-z0-9_-]{400,800}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{20,64000})\s+```", body)
    if saved:
        # Encrypted in the dashboard; stored as it is and never opened here.
        with open("data/assoc.enc", "w", encoding="ascii") as f:
            f.write(saved[1] + "\n")
        print("request=true\nchanged=true\nsaved=true", file=out)
        return
    m = re.search(r"```imora\s+([A-Za-z0-9+/=\s]{4,20000}?)```", body)
    if not m:
        print("request=false", file=out)
        return
    print("request=true", file=out)
    ops = json.loads(base64.b64decode("".join(m[1].split()), validate=True))
    data = {n: json.load(open(f"data/{n}.json", encoding="utf8")) for n in ("catalog", "podcasts")}
    before = json.dumps(data, sort_keys=True)
    if not isinstance(ops, list) or not 1 <= len(ops) <= 50:
        raise ValueError("bad request")
    for op in ops:
        if "item" in op:
            set_item(data["catalog"], op["item"])
        elif "prices" in op:
            set_prices(data["catalog"], op["prices"])
        elif "podcasts" in op:
            set_podcasts(data["podcasts"], op["podcasts"])
        else:
            raise ValueError("bad operation")
    changed = json.dumps(data, sort_keys=True) != before
    if changed:
        for n, d in data.items():
            with open(f"data/{n}.json", "w", encoding="utf8") as f:
                f.write(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
    print(f"changed={'true' if changed else 'false'}", file=out)


main()
