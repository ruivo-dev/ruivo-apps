#!/usr/bin/env python3
"""Fetch the curated CC0 asset set for Blood Summit Rush and write manifest.json.

Sources: Poly Haven (polyhaven.com, CC0 1.0 Universal) and ambientCG
(ambientcg.com, CC0 1.0 Universal). Raw downloads land under tools/cc0/raw/,
which is git-ignored; only this script, verify.py and manifest.json are
tracked so the set is reproducible without committing binaries.

Usage:
    python3 tools/cc0/fetch.py            # fetch missing/all assets, rebuild manifest
    python3 tools/cc0/fetch.py --force    # re-download everything
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "raw"
MANIFEST = ROOT / "manifest.json"

DOWNLOAD_DATE = "2026-12-30"
LICENCE = "CC0 1.0 Universal"
LICENCE_URL = "https://creativecommons.org/publicdomain/zero/1.0/"
USER_AGENT = (
    "BloodSummitRush-CC0-Sourcing/1.0 "
    "(asset pipeline; https://github.com/ruivo-dev/ruivo-apps)"
)
POLYHAVEN_LICENCE_URL = "https://polyhaven.com/license"
AMBIENTCG_LICENCE_URL = "https://ambientcg.com/license"

MODEL_SPECS = [
    {
        "id": "rock_07",
        "category": "rock / weathered boulder",
        "target_use": (
            "Alpine terrain hero boulders and ridge-edge rocks (Redhorn / Gale Pass); "
            "weathered granite surface reference for Blender normalisation."
        ),
    },
    {
        "id": "rock_09",
        "category": "rock / weathered boulder",
        "target_use": (
            "Terrain rock scatter and chute boulders; alternate rust-brown boulder "
            "for alpine and canyon maps."
        ),
    },
    {
        "id": "rock_face_01",
        "category": "rock / cliff face",
        "target_use": (
            "Redhorn cliff strata and landmark walls; layered sedimentary normal "
            "detail for terrain material normalisation."
        ),
    },
    {
        "id": "rock_face_02",
        "category": "rock / cliff face",
        "target_use": (
            "Mossy alpine cliff walls and landmark cliffs (The Peak / Hollow Giant); "
            "lichen and fissure detail reference."
        ),
    },
    {
        "id": "moon_rock_02",
        "category": "rock / angular scree",
        "target_use": (
            "Angular scree and mesa rocks for rugged alpine/glacier outcrops and "
            "hazard-zone dressing."
        ),
    },
    {
        "id": "moon_rock_04",
        "category": "rock / angular scree",
        "target_use": (
            "Larger angular rock forms for ridge silhouettes, canyon walls and "
            "Glassfall rock planters."
        ),
    },
    {
        "id": "tree_stump_01",
        "category": "forest / ground detail",
        "target_use": (
            "Forest-floor hero prop along the Peak and Gale Pass tree line; bark, "
            "root and moss detail reference."
        ),
    },
    {
        "id": "dry_branches_medium_01",
        "category": "forest / ground detail",
        "target_use": (
            "Scattered deadfall branches along tree line and ridge shelves; "
            "instanced forest-floor detail."
        ),
    },
    {
        "id": "street_lamp_01",
        "category": "city / street prop",
        "target_use": (
            "Glassfall city street lamps along canyon roads and tower plazas; "
            "cast-iron fixture reference for city lighting."
        ),
    },
    {
        "id": "stone_fire_pit",
        "category": "structure / alpine prop",
        "target_use": (
            "Alpine camp and trailhead landmark prop (fire pit); stone-ring asset "
            "reference for Peak staging."
        ),
    },
]

TEXTURE_SPECS = [
    {
        "id": "snow_02",
        "category": "texture / snow (powdery)",
        "target_use": (
            "Alpine snow diffuse/normal/roughness reference for Peak ridge shading "
            "and Blender terrain material normalisation."
        ),
        "maps": ["Diffuse", "nor_gl", "Rough"],
    },
    {
        "id": "snow_03",
        "category": "texture / snow (trampled)",
        "target_use": (
            "Compacted and trampled snow for track edges and transition zones; "
            "snow/rock blend reference."
        ),
        "maps": ["Diffuse", "nor_gl", "Rough"],
    },
    {
        "id": "rock_face_03",
        "category": "texture / rock face",
        "target_use": (
            "Rock detail surface already referenced by the terrain shader; 1K "
            "diffuse/normal/roughness for consistent terrain material matching."
        ),
        "maps": ["Diffuse", "nor_gl", "Rough"],
    },
]

AMBIENTCG_SPECS = [
    {
        "id": "Ice003",
        "category": "texture / ice",
        "target_use": (
            "Glacier map ice material reference (Glacier Bores / Blue Bore ice "
            "faces); fills the ice PBR gap not covered by Poly Haven snow sets."
        ),
        "variant": "1K-JPG",
        "zip_name": "Ice003_1K-JPG.zip",
        "source_url": "https://ambientcg.com/a/Ice003",
        "api_url": (
            "https://ambientcg.com/api/v2/full_json?type=Material&q=Ice003"
            "&include=downloadData"
        ),
        "download_url": "https://ambientcg.com/get?file=Ice003_1K-JPG.zip",
        "author": "ambientCG (Struffel Productions)",
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def tree_digest(file_entries: list[dict]) -> str:
    """Deterministic asset digest over sorted '<sha256>  <relative_path>\\n' lines."""
    lines = [
        f"{entry['sha256']}  {entry['path'].removeprefix('raw/')}\n"
        for entry in sorted(file_entries, key=lambda e: e["path"])
    ]
    return hashlib.sha256("".join(lines).encode("utf-8")).hexdigest()


def http_json(url: str) -> dict:
    req = urllib.request.Request(
        url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)


def download(url: str, dest: Path, force: bool = False) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0 and not force:
        return
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=180) as resp, tmp.open("wb") as out:
        shutil.copyfileobj(resp, out, length=1 << 20)
    tmp.replace(dest)


def rel_path(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def entry_for(path: Path, url: str) -> dict:
    return {
        "path": rel_path(path),
        "url": url,
        "bytes": path.stat().st_size,
        "sha256": sha256_file(path),
    }


def gltf_stats(gltf_path: Path) -> dict:
    data = json.loads(gltf_path.read_text(encoding="utf-8"))
    accessors = data.get("accessors", [])
    triangles = 0
    vertices = 0
    meshes = 0
    for mesh in data.get("meshes", []):
        meshes += 1
        for prim in mesh.get("primitives", []):
            if prim.get("mode", 4) != 4:
                continue
            pos = prim.get("attributes", {}).get("POSITION")
            if pos is not None:
                vertices += accessors[pos]["count"]
            if "indices" in prim:
                triangles += accessors[prim["indices"]]["count"] // 3
            elif pos is not None:
                triangles += accessors[pos]["count"] // 3
    return {"meshes": meshes, "vertices": vertices, "triangles": triangles}


def fetch_polyhaven_model(spec: dict, force: bool) -> dict:
    asset_id = spec["id"]
    source_url = f"https://polyhaven.com/a/{asset_id}"
    api_file_url = f"https://api.polyhaven.com/files/{asset_id}"
    metadata_url = f"https://api.polyhaven.com/info/{asset_id}"
    meta = http_json(metadata_url)
    files_api = http_json(api_file_url)
    variant_key = "1k"
    try:
        node = files_api["gltf"][variant_key]["gltf"]
    except KeyError as exc:  # pragma: no cover - upstream schema guard
        raise RuntimeError(f"{asset_id}: no glTF {variant_key} variant") from exc

    asset_dir = RAW / "models" / asset_id
    main_name = Path(node["url"]).name
    main_dest = asset_dir / main_name
    download(node["url"], main_dest, force)
    files = [entry_for(main_dest, node["url"])]
    for include_name, include in sorted(node.get("include", {}).items()):
        dest = asset_dir / include_name
        download(include["url"], dest, force)
        files.append(entry_for(dest, include["url"]))

    stats = gltf_stats(main_dest)
    metadata_poly = meta.get("polycount")
    if metadata_poly is not None and metadata_poly != stats["triangles"]:
        print(
            f"note: {asset_id}: metadata polycount {metadata_poly} != glTF "
            f"triangles {stats['triangles']} (recording both)",
            file=sys.stderr,
        )
    files.sort(key=lambda e: e["path"])
    return {
        "id": asset_id,
        "name": meta.get("name", asset_id),
        "source": "Poly Haven",
        "source_url": source_url,
        "api_file_url": api_file_url,
        "metadata_url": metadata_url,
        "authors": meta.get("authors", {}),
        "licence": LICENCE,
        "licence_url": LICENCE_URL,
        "licence_verified_at": POLYHAVEN_LICENCE_URL,
        "download_date": DOWNLOAD_DATE,
        "category": spec["category"],
        "target_use": spec["target_use"],
        "variant": f"glTF {variant_key}",
        "raw_polygon_count": metadata_poly,
        "gltf_triangles": stats["triangles"],
        "gltf_vertices": stats["vertices"],
        "gltf_meshes": stats["meshes"],
        "polygon_count_note": (
            "raw_polygon_count is Poly Haven's advertised metadata polycount; "
            "gltf_triangles is measured from the downloaded glTF indices."
        ),
        "byte_size": sum(e["bytes"] for e in files),
        "sha256": tree_digest(files),
        "sha256_method": (
            "sha256 over sorted '<sha256>  <path-without-raw-prefix>\\n' lines "
            "of files[]"
        ),
        "files": files,
    }


def fetch_polyhaven_texture(spec: dict, force: bool) -> dict:
    asset_id = spec["id"]
    source_url = f"https://polyhaven.com/a/{asset_id}"
    api_file_url = f"https://api.polyhaven.com/files/{asset_id}"
    metadata_url = f"https://api.polyhaven.com/info/{asset_id}"
    meta = http_json(metadata_url)
    files_api = http_json(api_file_url)
    asset_dir = RAW / "textures" / asset_id
    files = []
    for map_name in spec["maps"]:
        try:
            node = files_api[map_name]["1k"]["jpg"]
        except KeyError as exc:  # pragma: no cover - upstream schema guard
            raise RuntimeError(f"{asset_id}: no {map_name} 1k jpg variant") from exc
        dest = asset_dir / Path(node["url"]).name
        download(node["url"], dest, force)
        files.append(entry_for(dest, node["url"]))
    files.sort(key=lambda e: e["path"])
    return {
        "id": asset_id,
        "name": meta.get("name", asset_id),
        "source": "Poly Haven",
        "source_url": source_url,
        "api_file_url": api_file_url,
        "metadata_url": metadata_url,
        "authors": meta.get("authors", {}),
        "licence": LICENCE,
        "licence_url": LICENCE_URL,
        "licence_verified_at": POLYHAVEN_LICENCE_URL,
        "download_date": DOWNLOAD_DATE,
        "category": spec["category"],
        "target_use": spec["target_use"],
        "variant": "1K JPG (diffuse, normal GL, roughness)",
        "raw_polygon_count": 0,
        "gltf_triangles": 0,
        "gltf_vertices": 0,
        "gltf_meshes": 0,
        "polygon_count_note": "Surface texture set; no mesh geometry.",
        "byte_size": sum(e["bytes"] for e in files),
        "sha256": tree_digest(files),
        "sha256_method": (
            "sha256 over sorted '<sha256>  <path-without-raw-prefix>\\n' lines "
            "of files[]"
        ),
        "files": files,
    }


def safe_extract(zip_path: Path, dest_dir: Path) -> list[Path]:
    extracted = []
    with zipfile.ZipFile(zip_path) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            target = (dest_dir / info.filename).resolve()
            if not str(target).startswith(str(dest_dir.resolve()) + "/"):
                raise RuntimeError(f"unsafe zip entry: {info.filename}")
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, target.open("wb") as out:
                shutil.copyfileobj(src, out)
            extracted.append(target)
    return sorted(extracted)


def fetch_ambientcg(spec: dict, force: bool) -> dict:
    asset_id = spec["id"]
    asset_dir = RAW / "ambientcg" / asset_id
    zip_dest = asset_dir / spec["zip_name"]
    download(spec["download_url"], zip_dest, force)
    files = [entry_for(zip_dest, spec["download_url"])]
    extracted_dir = asset_dir / "extracted"
    extracted = safe_extract(zip_dest, extracted_dir)
    for path in extracted:
        files.append(entry_for(path, spec["download_url"]))
    files.sort(key=lambda e: e["path"])
    return {
        "id": asset_id,
        "name": f"ambientCG {asset_id}",
        "source": "ambientCG",
        "source_url": spec["source_url"],
        "api_file_url": spec["api_url"],
        "metadata_url": spec["source_url"],
        "authors": {spec["author"]: "All"},
        "licence": LICENCE,
        "licence_url": LICENCE_URL,
        "licence_verified_at": AMBIENTCG_LICENCE_URL,
        "download_date": DOWNLOAD_DATE,
        "category": spec["category"],
        "target_use": spec["target_use"],
        "variant": spec["variant"] + " zip (extracted alongside)",
        "raw_polygon_count": 0,
        "gltf_triangles": 0,
        "gltf_vertices": 0,
        "gltf_meshes": 0,
        "polygon_count_note": "Surface texture set; no mesh geometry.",
        "byte_size": sum(e["bytes"] for e in files),
        "sha256": tree_digest(files),
        "sha256_method": (
            "sha256 over sorted '<sha256>  <path-without-raw-prefix>\\n' lines "
            "of files[]"
        ),
        "files": files,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="re-download all files")
    args = parser.parse_args()

    assets = []
    for spec in MODEL_SPECS:
        if spec.get("skip"):
            continue
        print(f"fetching model {spec['id']} ...", file=sys.stderr)
        assets.append(fetch_polyhaven_model(spec, args.force))
    for spec in TEXTURE_SPECS:
        print(f"fetching texture {spec['id']} ...", file=sys.stderr)
        assets.append(fetch_polyhaven_texture(spec, args.force))
    for spec in AMBIENTCG_SPECS:
        print(f"fetching ambientCG {spec['id']} ...", file=sys.stderr)
        assets.append(fetch_ambientcg(spec, args.force))

    total = sum(a["byte_size"] for a in assets)
    manifest = {
        "schema": 1,
        "project": "Blood Summit Rush",
        "generated": DOWNLOAD_DATE,
        "download_date": DOWNLOAD_DATE,
        "licence": LICENCE,
        "licence_url": LICENCE_URL,
        "sources": {
            "Poly Haven": {
                "url": "https://polyhaven.com/",
                "licence": "CC0 1.0 Universal",
                "licence_page": POLYHAVEN_LICENCE_URL,
                "api": "https://api.polyhaven.com/",
                "verified": DOWNLOAD_DATE,
            },
            "ambientCG": {
                "url": "https://ambientcg.com/",
                "licence": "CC0 1.0 Universal",
                "licence_page": AMBIENTCG_LICENCE_URL,
                "api": "https://ambientcg.com/api/v2/full_json",
                "verified": DOWNLOAD_DATE,
            },
        },
        "asset_count": len(assets),
        "total_manifest_bytes": total,
        "assets": assets,
    }
    MANIFEST.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(
        f"wrote {rel_path(MANIFEST)}: {len(assets)} assets, "
        f"{total} bytes across manifest files",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
