#!/usr/bin/env python3
"""Daily monotonic citation updater for _data/citations.yml via OpenAlex API.

- Strictly non-decreasing: only raises counts when OpenAlex > existing count,
  so manually entered Google Scholar counts are never overwritten downwards.
- Auto-discovers OpenAlex work IDs for newly added papers in _publications/.
- Uses only Python standard library.
"""

import glob
import json
import os
import re
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CITATIONS_FILE = os.path.join(ROOT, "_data", "citations.yml")
PUBS_GLOB = os.path.join(ROOT, "_publications", "**", "*.md")
HEADERS = {"User-Agent": "HongyangDuWebsite/1.0 (mailto:hongyang_du@brown.edu)"}


def fetch_json(url: str):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def parse_citations_yml(path: str) -> dict:
    data = {}
    if not os.path.exists(path):
        return data
    current = None
    with open(path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.rstrip("\n")
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            m_key = re.match(r"^([A-Za-z0-9_-]+):\s*$", line)
            if m_key:
                current = m_key.group(1)
                data[current] = {}
                continue
            if current is not None:
                m_field = re.match(r"^\s+([A-Za-z0-9_]+):\s*(.+?)\s*$", line)
                if m_field:
                    k, v = m_field.group(1), m_field.group(2).strip().strip('"').strip("'")
                    data[current][k] = int(v) if k == "citations" and v.isdigit() else v
    return data


def write_citations_yml(path: str, data: dict) -> None:
    lines = [
        "# Monotonic citation counts and OpenAlex work IDs (keyed by filename without .md).",
        "# You can manually put higher Google Scholar counts here; daily updates only increase counts.",
    ]
    for key in sorted(data.keys()):
        entry = data[key]
        lines.append(f"{key}:")
        if entry.get("openalex_id"):
            lines.append(f"  openalex_id: {entry['openalex_id']}")
        if "citations" in entry and entry["citations"] is not None:
            lines.append(f"  citations: {int(entry['citations'])}")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def extract_pub_meta(md_path: str) -> tuple:
    with open(md_path, "r", encoding="utf-8") as f:
        text = f.read()
    title_m = re.search(r'^title:\s*"(.*?)"', text, re.M)
    paper_m = re.search(r"^\s*Paper:\s*(\S+)", text, re.M)
    title = title_m.group(1) if title_m else ""
    url = paper_m.group(1) if paper_m else ""
    return title, url


def resolve_new_work(title: str, url: str):
    doi = None
    arxiv_m = re.search(r"arxiv\.org/abs/(\d{4}\.\d{4,5})", url, re.I)
    if arxiv_m:
        doi = f"10.48550/arXiv.{arxiv_m.group(1)}"
    else:
        doi_m = re.search(r"(10\.\d{4,9}/[^\s?#]+)", url, re.I)
        if doi_m:
            doi = doi_m.group(1).rstrip(".,;")

    if doi:
        try:
            d = fetch_json(
                f"https://api.openalex.org/works/https://doi.org/{urllib.parse.quote(doi)}"
                "?select=id,cited_by_count"
            )
            if d.get("id"):
                return d["id"].split("/")[-1], d.get("cited_by_count", 0)
        except Exception:
            pass

    if title:
        try:
            q = urllib.parse.quote(re.sub(r"[:–—]", " ", title))
            d = fetch_json(
                f"https://api.openalex.org/works?search={q}&per-page=3&select=id,title,cited_by_count"
            )
            prefix = title.lower()[:25]
            for w in d.get("results", []):
                if w.get("title") and prefix in w["title"].lower():
                    return w["id"].split("/")[-1], w.get("cited_by_count", 0)
        except Exception:
            pass
    return None, None


def main() -> None:
    data = parse_citations_yml(CITATIONS_FILE)
    changed = False

    # Discover any new publications missing from citations.yml
    for md_path in sorted(glob.glob(PUBS_GLOB, recursive=True)):
        key = os.path.splitext(os.path.basename(md_path))[0]
        if key not in data or not data[key].get("openalex_id"):
            title, url = extract_pub_meta(md_path)
            wid, count = resolve_new_work(title, url)
            if wid:
                prev = data.get(key, {}).get("citations")
                new_count = max(prev, count) if isinstance(prev, int) else count
                data[key] = {"openalex_id": wid, "citations": new_count}
                changed = True
                print(f"[NEW] {key}: {wid} -> {new_count}")

    # Batch-refresh all known OpenAlex work IDs (strictly monotonic)
    id_to_keys = {}
    for key, entry in data.items():
        wid = entry.get("openalex_id")
        if wid:
            id_to_keys.setdefault(wid, []).append(key)

    wids = list(id_to_keys.keys())
    for i in range(0, len(wids), 50):
        batch = wids[i : i + 50]
        url = (
            "https://api.openalex.org/works?filter=openalex:"
            + urllib.parse.quote("|".join(batch))
            + "&per-page=50&select=id,cited_by_count"
        )
        res = fetch_json(url)
        for work in res.get("results", []):
            wid = work["id"].split("/")[-1]
            live_count = work.get("cited_by_count")
            if not isinstance(live_count, int):
                continue
            for key in id_to_keys.get(wid, []):
                old_count = data[key].get("citations")
                if not isinstance(old_count, int) or live_count > old_count:
                    print(f"[UPDATE] {key}: {old_count} -> {live_count}")
                    data[key]["citations"] = live_count
                    changed = True

    if changed:
        write_citations_yml(CITATIONS_FILE, data)
        print("Updated _data/citations.yml")
    else:
        print("No citation increases found.")


if __name__ == "__main__":
    main()
