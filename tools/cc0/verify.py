#!/usr/bin/env python3
"""Verify tools/cc0/manifest.json against files on disk.

Checks: valid JSON schema, required fields, CC0 licence, every listed file
exists with matching byte size and sha256, asset-level tree digest matches,
glTF triangle counts match measured indices, and reports total raw size and
per-asset polygon counts. Exits non-zero on any failure.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "raw"
MANIFEST = ROOT / "manifest.json"

REQUIRED_ASSET_KEYS = [
    "id",
    "source_url",
    "api_file_url",
    "authors",
    "licence",
    "download_date",
    "sha256",
    "byte_size",
    "raw_polygon_count",
    "category",
    "target_use",
    "files",
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def tree_digest(files: list[dict]) -> str:
    lines = [
        f"{f['sha256']}  {f['path'].removeprefix('raw/')}\n"
        for f in sorted(files, key=lambda e: e["path"])
    ]
    return hashlib.sha256("".join(lines).encode("utf-8")).hexdigest()


def gltf_triangles(path: Path) -> int:
    data = json.loads(path.read_text(encoding="utf-8"))
    accessors = data.get("accessors", [])
    tris = 0
    for mesh in data.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if prim.get("mode", 4) != 4:
                continue
            if "indices" in prim:
                tris += accessors[prim["indices"]]["count"] // 3
            else:
                pos = prim["attributes"]["POSITION"]
                tris += accessors[pos]["count"] // 3
    return tris


def main() -> int:
    errors: list[str] = []

    try:
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"FAIL: manifest.json is not valid JSON: {exc}")
        return 1

    assets = manifest.get("assets")
    if not isinstance(assets, list) or not assets:
        print("FAIL: manifest.assets missing or empty")
        return 1

    seen_ids: set[str] = set()
    seen_paths: set[str] = set()
    listed_bytes = 0
    listed_count = 0
    total_raw_polys = 0
    total_gltf_tris = 0

    for asset in assets:
        aid = asset.get("id", "<missing-id>")
        for key in REQUIRED_ASSET_KEYS:
            if key not in asset:
                errors.append(f"{aid}: missing required key {key!r}")
        if aid in seen_ids:
            errors.append(f"{aid}: duplicate asset id")
        seen_ids.add(aid)
        if asset.get("licence") != "CC0 1.0 Universal":
            errors.append(f"{aid}: unexpected licence {asset.get('licence')!r}")
        if asset.get("download_date") != "2026-12-30":
            errors.append(f"{aid}: unexpected download_date {asset.get('download_date')!r}")

        files = asset.get("files") or []
        if not files:
            errors.append(f"{aid}: no files listed")
            continue

        asset_bytes = 0
        gltf_path = None
        for entry in files:
            rel = entry.get("path", "")
            if rel in seen_paths:
                errors.append(f"{aid}: duplicate file path {rel}")
            seen_paths.add(rel)
            path = ROOT / rel
            if not path.is_file():
                errors.append(f"{aid}: missing file {rel}")
                continue
            listed_count += 1
            size = path.stat().st_size
            digest = sha256_file(path)
            asset_bytes += size
            listed_bytes += size
            if size != entry.get("bytes"):
                errors.append(
                    f"{aid}: size mismatch for {rel}: manifest {entry.get('bytes')} != disk {size}"
                )
            if digest != entry.get("sha256"):
                errors.append(f"{aid}: sha256 mismatch for {rel}")
            if rel.endswith(".gltf"):
                gltf_path = path

        if asset_bytes != asset.get("byte_size"):
            errors.append(
                f"{aid}: byte_size {asset.get('byte_size')} != sum of files {asset_bytes}"
            )
        expected_tree = tree_digest(files)
        if asset.get("sha256") != expected_tree:
            errors.append(f"{aid}: asset tree sha256 mismatch")

        raw_poly = asset.get("raw_polygon_count") or 0
        total_raw_polys += raw_poly
        if gltf_path is not None:
            tris = gltf_triangles(gltf_path)
            if tris != asset.get("gltf_triangles"):
                errors.append(
                    f"{aid}: gltf_triangles {asset.get('gltf_triangles')} != measured {tris}"
                )
            total_gltf_tris += tris
        elif asset.get("gltf_triangles"):
            errors.append(f"{aid}: gltf_triangles set without a .gltf file")

        polys_label = str(raw_poly) if raw_poly else "-"
        tris_label = str(asset.get("gltf_triangles") or "-")
        print(
            f"OK {aid:<24} raw_polys={polys_label:<7} gltf_tris={tris_label:<7} "
            f"files={len(files):<2} bytes={asset_bytes:<9} sha256={asset.get('sha256')[:12]}"
        )

    raw_files = [p for p in RAW.rglob("*") if p.is_file()]
    raw_disk_bytes = sum(p.stat().st_size for p in raw_files)
    disk_rel = {p.relative_to(ROOT).as_posix() for p in raw_files}
    unlisted = sorted(disk_rel - seen_paths)

    if raw_disk_bytes != listed_bytes:
        errors.append(
            f"raw disk size {raw_disk_bytes} != listed manifest bytes {listed_bytes}"
        )
    if unlisted:
        # Ignore stale partial downloads but make them visible.
        print(f"WARN: {len(unlisted)} file(s) under raw/ not in manifest:")
        for rel in unlisted:
            print(f"  - {rel}")

    print()
    print(f"assets: {len(assets)} (unique ids: {len(seen_ids)})")
    print(f"files verified: {listed_count}")
    print(f"total raw size (manifest files): {listed_bytes} bytes ({listed_bytes / 1048576:.2f} MiB)")
    print(f"total raw size (all files under raw/): {raw_disk_bytes} bytes ({raw_disk_bytes / 1048576:.2f} MiB)")
    print(f"total raw polygon count (Poly Haven metadata): {total_raw_polys}")
    print(f"total glTF triangles (measured): {total_gltf_tris}")
    if errors:
        print(f"\nFAIL: {len(errors)} error(s):")
        for err in errors:
            print(f"  - {err}")
        return 1
    print("\nPASS: manifest valid, all files exist, all hashes match.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
