"""Builds src/data/pz/{recipes.json,icons.png,builds.png} for /zomboid from a local Project Zomboid (Build 42) install.
Needs Pillow. Re-run after each game update:
    python scripts/pz/extract.py [path/to/ProjectZomboid] [--version 42.23.0] [-v]
The version is read from ~/Zomboid/console.txt, which is only as fresh as the last launch: pass --version
if the game has updated since you last played."""
import argparse, io, json, re, struct
from collections import defaultdict
from pathlib import Path
from PIL import Image

STEAM = [Path.home() / "Library/Application Support/Steam/steamapps/common/ProjectZomboid", Path(r"D:\SteamLibrary\steamapps\common\ProjectZomboid"),
         Path(r"C:\Program Files (x86)\Steam\steamapps\common\ProjectZomboid")]
ap = argparse.ArgumentParser()
ap.add_argument("game", nargs="?", type=Path); ap.add_argument("--version"); ap.add_argument("-v", action="store_true")
args = ap.parse_args()
GAME = args.game or next((p for p in STEAM if p.exists()), None)
if not GAME: ap.error("game not found, pass its folder")
# on macOS the game files sit inside the app bundle
MEDIA = next((m for m in (GAME / "media", GAME / "Project Zomboid.app/Contents/Java/media") if m.exists()), None)
if not MEDIA: ap.error(f"no media folder in {GAME}")
OUT = Path(__file__).resolve().parents[2] / "src/data/pz"
SCRIPTS, EN = MEDIA / "scripts" / "generated", MEDIA / "lua/shared/Translate/EN"
read = lambda p: Path(p).read_text(encoding="utf-8", errors="replace")
tr = lambda n: json.loads(read(EN / f"{n}.json"), strict=False)

# ---------- script parser: every block becomes {head, props:[str], kids:[block]} ----------
def parse(text):
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    root = cur = {"head": "", "props": [], "kids": []}
    stack, buf = [], ""
    def flush():
        nonlocal buf
        cur["props"] += [l.strip() for l in buf.split("\n") if l.strip()]
        buf = ""
    for ch in text:
        if ch == "{":
            lines = [l.strip() for l in buf.split("\n") if l.strip()]
            cur["props"] += lines[:-1]
            node = {"head": lines[-1] if lines else "", "props": [], "kids": []}
            cur["kids"].append(node); stack.append(cur); cur, buf = node, ""
        elif ch == "}":
            flush(); cur = stack.pop() if stack else root
        elif ch == ",": flush()
        else: buf += ch
    return root

def walk(n):
    for k in n["kids"]:
        yield k; yield from walk(k)
def props(n):
    return {a.strip().lower(): b.strip() for a, _, b in (p.partition("=") for p in n["props"]) if b}
lst = lambda s: [x.strip() for x in (s or "").split(";") if x.strip()]
full = lambda s: s if "." in s else "Base." + s
def levels(s): return [[a, int(b)] for a, b in (x.split(":") for x in lst(s))]
def pretty(s): return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s.replace("_", " ")).strip()

blocks = [b for f in sorted(SCRIPTS.rglob("*.txt")) if "TEMPORARY" not in str(f) and "sounds" not in f.parts for b in walk(parse(read(f)))]
# names and pictures of buildable structures live in separate "xuiSkin" files
skins = {}
for f in sorted((MEDIA / "scripts").rglob("*.txt")):
    if "TEMPORARY" in str(f) or "ES_" not in (text := read(f)): continue
    for b in walk(parse(text)):
        if b["head"].startswith("entity ES_") and props(b).get("icon"): skins.setdefault(b["head"].split()[1], props(b))
names, rnames, ig, ui = tr("ItemName"), tr("Recipes"), tr("IG_UI"), tr("UI")

items, tag_items, researched, taught, traits, jobs, benches, builds, station = {}, defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list), {}, {}
for b in blocks:
    kind, _, name = b["head"].partition(" "); name = name.strip(); p = props(b)
    if kind == "item" and "itemtype" in p:
        i = "Base." + name
        items[i] = {"n": names.get(i, pretty(name)), "icon": p.get("icon") or lst(p.get("iconsfortexture"))[:1] or "", "drain": p["itemtype"] == "base:drainable"}
        for t in lst(p.get("tags")): tag_items[t.lower()].append(i)
        for r in lst(p.get("researchablerecipes")): researched[r].append(i)
        for r in lst(p.get("learnedrecipes")): taught[r].append(i)
    elif kind in ("character_trait_definition", "character_profession_definition"):
        for r in lst(p.get("grantedrecipes")):
            (traits if "trait" in kind else jobs)[r].append(ui.get(p.get("uiname"), pretty(name.split(":")[-1])))
    elif kind == "entity":
        comp = {k["head"]: k for k in b["kids"]}
        cr = comp.get("component CraftRecipe")
        if cr and props(cr).get("category") != "Debug":
            skin = skins.get(props(comp.get("component UiConfig", {"props": []})).get("entitystyle"), {})
            label = skin.get("displayname", "")
            i = "Build." + name; builds[i] = cr
            items[i] = {"n": re.sub(r"^Construct ", "", rnames.get(label.replace(" ", "")) or rnames.get(name) or pretty(label or name)), "icon": skin.get("icon", ""), "drain": False}
            if "component CraftBench" in comp: station[pretty(name).replace("Forge Primitive", "Primitive")] = i
        for k in b["kids"]:
            if k["head"].startswith("component "):
                for t in lst(props(k).get("recipes")): benches[t].append(pretty(name).replace("Forge Primitive", "Primitive"))

# ---------- recipes ----------
def io_line(s):
    m = re.match(r"([-+]?)(item|fluid|energy)\s+([\d.]+)\s*(.*)", s)
    if not m: return None
    rest = m[4]; grab = lambda k: lst((re.search(k + r"\[([^\]]*)\]", rest) or [0, ""])[1])
    ids = re.search(r"(?:^|\s)\[([^\]]*)\]", rest); single = re.match(r"([A-Za-z]\w*\.\S+)", rest)
    d = {"kind": m[2], "sign": m[1], "n": float(m[3]), "tags": [t.lower() for t in grab("tags")], "flags": grab("flags"),
         "ids": lst(ids[1]) if ids else [single[1]] if single else [], "keep": "mode:keep" in rest,
         "maps": grab("mappers"), "out": (re.search(r"mapper:(\w+)", rest) or [0, None])[1], "cats": grab("categories")}
    d["ids"] = [full(re.sub(r"^\d+:", "", x)) if m[2] == "item" and x != "*" else x for x in d["ids"]]
    return d

PLACES = {"AnySurfaceCraft", "InHandCraft"}
recipes, skipped = {}, []
for rid, b in [(b["head"].split(None, 1)[1].strip(), b) for b in blocks if b["head"].startswith("craftRecipe ")] + list(builds.items()):
    p, build = props(b), rid in builds
    src_id = rid.removeprefix("Build.") if build else rid
    kid = lambda h: next((k for k in b["kids"] if k["head"].split()[0] == h), {"props": []}) if b["kids"] else {"props": []}
    mappers = {}
    for k in b["kids"]:
        if k["head"].startswith("itemMapper"):
            mp = defaultdict(list)
            for q in k["props"]:
                a, _, c = q.partition("=")
                if c and a.strip() != "default": mp[full(a.strip())] += [full(x) for x in lst(c)]
            mappers[k["head"].split()[1]] = mp
    ins = []
    for d in filter(None, map(io_line, kid("inputs")["props"])):
        if d["kind"] == "fluid" and ins:
            what = [pretty(x) for x in d["ids"] + d["cats"]]
            if ins[-1].get("any"): ins[-1] = {}
            ins[-1]["f"] = [d["n"], what]; continue
        if d["kind"] != "item": continue
        e = {"n": int(d["n"]) if d["n"].is_integer() else d["n"]}
        if d["ids"] == ["*"]: e["any"] = 1
        elif d["ids"]: e["i"] = [x for x in d["ids"] if x in items]
        if d["tags"]: e["t"] = d["tags"]
        if d["keep"]: e["k"] = 1
        if "IsNotDull" in d["flags"]: e["sharp"] = 1
        if any(f.startswith("MayDegrade") for f in d["flags"]): e["wear"] = 1
        pool = e.get("i") or [x for t in d["tags"] for x in tag_items[t]]
        if pool and "ItemCount" not in d["flags"] and all(items[x]["drain"] for x in pool): e["uses"] = 1
        e["_m"] = d["maps"]; ins.append(e)
    outs = []
    for d in filter(None, map(io_line, kid("outputs")["props"])):
        if d["kind"] != "item": continue
        if d["out"]:
            idx = next((n for n, e in enumerate(ins) if d["out"] in e.get("_m", [])), None)
            for o, src in mappers.get(d["out"], {}).items():
                src = [s for s in src if s in items]
                if o in items: outs.append([o, int(d["n"])] + ([idx, src] if idx is not None and src else []))
        else: outs += [[o, int(d["n"])] for o in d["ids"] if o in items]
    if build: outs = [[rid, 1]]
    for e in ins: e.pop("_m", None)
    if not outs: skipped.append(rid); continue
    tags = lst(p.get("tags")); r = {"n": items[rid]["n"] if build else rnames.get(rid, pretty(rid)), "c": p.get("category", ""), "s": round(float(p["time"]) / 10, 1), "in": ins, "out": outs}
    if build: r["build"] = 1; tags = ["InHandCraft", "CanBeDoneInDark"]  # built from the build menu: no bench, light rule not known
    bench = [x for t in tags if t not in PLACES for x in benches.get(t, [])]
    if "InHandCraft" in tags: pass
    elif "AnySurfaceCraft" in tags: r["surf"] = 1
    if bench and not PLACES & set(tags): r["bench"] = list(dict.fromkeys(bench))
    if not PLACES & set(tags) and not bench: r["where"] = [pretty(t) for t in tags if t not in ("CanBeDoneInDark", "Outdoors", "CanBeDoneFromFloor")]
    if "CanBeDoneInDark" in tags: r["dark"] = 1
    if "Outdoors" in tags: r["outdoors"] = 1
    for k, key in (("skillrequired", "req"), ("autolearnall", "all"), ("autolearnany", "anyl"), ("xpaward", "xp")):
        if p.get(k): r[key] = levels(p[k])
    if p.get("needtobelearn", "").lower() == "true":
        r["learn"] = 1
        for k, src in (("mags", taught), ("res", researched), ("traits", traits), ("jobs", jobs)):
            if src[src_id] and not (k == "res" and "CannotBeResearched" in tags): r[k] = list(dict.fromkeys(src[src_id]))
    recipes[rid] = r

# ---------- where raw items come from ----------
loot = set(re.findall(r'"([\w.]+)"', read(MEDIA / "lua/server/Items/ProceduralDistributions.lua") + read(MEDIA / "lua/server/Items/Distributions.lua")))
forage = set(re.findall(r'"(Base\.\w+)"', "".join(read(f) for f in (MEDIA / "lua/shared/Foraging").rglob("*.lua"))))
SPECIES = [("hen|cockerel|chick", "chicken"), ("turkey|gobbler", "turkey"), ("cow|bull", "cow"), ("ewe|ram|lamb", "sheep"), ("sow|boar|piglet", "pig"), ("doe|buck|fawn|deer", "deer"),
           ("rabbit|rab", "rabbit"), ("raccoon|racoon", "raccoon"), ("rat", "rat"), ("mouse|mice", "mouse")]
butcher = defaultdict(set)
for f in (MEDIA / "lua/shared/Definitions/animal").glob("*Parts*.lua"):
    for var, it in re.findall(r'table\.insert\((\w+)\.\w+, *\{ *item *= *"(Base\.\w+)"', read(f)) + re.findall(r'(\w+)\.(?:head|skull|feather|leather) *= *"(Base\.\w+)"', read(f)):
        butcher[it].add(next((s for rx, s in SPECIES if re.match(rx, var)), var))

used_tags = {t for r in recipes.values() for e in r["in"] for t in e.get("t", [])}
used = {x for r in recipes.values() for x in [o[0] for o in r["out"]] + [i for e in r["in"] for i in e.get("i", [])] + r.get("mags", []) + r.get("res", [])}
used |= {i for t in used_tags for i in tag_items[t]}

# ---------- icons: read the game's texture packs, write one atlas ----------
want = defaultdict(list)
for i in used:
    ic = items[i]["icon"]; ic = ic[0] if isinstance(ic, list) else ic
    if ic: want[ic if i in builds else "Item_" + ic].append(i)
found = {}
def pack(path):
    d = path.read_bytes(); v2 = d[:4] == b"PZPK"; pos = 8 if v2 else 0
    def i32():
        nonlocal pos; pos += 4; return struct.unpack_from("<i", d, pos - 4)[0]
    def s():
        nonlocal pos; n = i32(); pos += n; return d[pos - n:pos].decode("latin1")
    for _ in range(i32()):
        s(); n = i32(); i32(); ents = [(s(), *[i32() for _ in range(8)]) for _ in range(n)]
        if v2: size = i32(); png = d[pos:pos + size]; pos += size
        else: end = d.index(b"\xef\xbe\xad\xde", pos); png = d[pos:end]; pos = end + 4
        hits = [e for e in ents if e[0] in want and e[0] not in found]
        if hits:
            page = Image.open(io.BytesIO(png)).convert("RGBA")
            for nm, x, y, w, h, ox, oy, fw, fh in hits:
                im = Image.new("RGBA", (max(fw, w), max(fh, h))); im.paste(page.crop((x, y, x + w, y + h)), (ox, oy)); found[nm] = im
for f in ("UI2.pack", "UI.pack", "RadioIcons.pack", "IconsMoveables.pack"): pack(MEDIA / "texturepacks" / f)
for f in [*(MEDIA / "textures").rglob("Item_*.png"), *(MEDIA / "textures").rglob("Build_*.png")]:
    if f.stem in want and f.stem not in found: found[f.stem] = Image.open(f).convert("RGBA")
COLS = 48
def atlas(file, pics, cell):
    """Packs the pictures into one sheet, fills at{item: cell number}, returns the row count."""
    sheet = Image.new("RGBA", (COLS * cell, ((len(pics) - 1) // COLS + 1) * cell)); at = {}
    for n, nm in enumerate(sorted(pics)):
        im = found[nm]; box = im.getbbox()
        if box: im = im.crop(box)
        if max(im.size) > cell: im.thumbnail((cell, cell), Image.LANCZOS)
        sheet.paste(im, (n % COLS * cell + (cell - im.width) // 2, n // COLS * cell + (cell - im.height) // 2))
        for i in want[nm]: at[i] = n
    sheet.save(OUT / file, optimize=True)
    return at, sheet.height // cell
OUT.mkdir(parents=True, exist_ok=True)
at, rows = atlas("icons.png", [n for n in found if n.startswith("Item_")], 32)
bat, brows = atlas("builds.png", [n for n in found if not n.startswith("Item_")], 64)

data_items = {}
for i in sorted(used):
    e = {"n": items[i]["n"]}
    if i in at: e["a"] = at[i]
    elif i in bat: e["b"] = bat[i]
    if i in loot or i[5:] in loot: e["loot"] = 1
    if i in forage: e["forage"] = 1
    if butcher[i]: e["butcher"] = sorted(butcher[i])
    data_items[i] = e
perks = {k for r in recipes.values() for f in ("req", "all", "anyl", "xp") for k, _ in r.get(f, [])}
log = Path.home() / "Zomboid/console.txt"
ver = args.version or (re.search(r"version=(4\d\.[\d.]+)", read(log)) or [0, ""])[1] if log.exists() or args.version else ""
data = {"version": ver, "cols": COLS, "rows": rows, "brows": brows, "items": data_items, "recipes": recipes, "stations": station,
        "tags": {t: tag_items[t] for t in sorted(used_tags)}, "perks": {k: ig.get("IGUI_perks_" + k, pretty(k)) for k in sorted(perks)}}
(OUT / "recipes.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{ver}: {len(recipes)} recipes ({len(builds)} buildable), {len(data_items)} items, {len(at) + len(bat)} with pictures; {len(skipped)} recipes make no item (skipped)")
if args.v: print("skipped:", skipped, "\nno picture:", [i for i in data_items if i not in at and i not in bat], "\nbuild picture sizes:", sorted({found[n].size for n in found if n.startswith("Build_")}))
