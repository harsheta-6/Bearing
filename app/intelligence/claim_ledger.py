"""Versioned provenance for educational cards."""

from hashlib import sha256
import json
from urllib.parse import urlparse


def ledger_for(catalog):
    sources = catalog["sources"]
    registered = {}
    for key, link in sources.items():
        url = urlparse(link)
        if url.scheme != "https" or not url.hostname or url.username or url.password:
            raise ValueError(f"Invalid evidence URL for {key}")
        registered[key] = {"url": link, "host": url.hostname}
    claims = {}
    for entry in catalog["entries"]:
        if entry["review_status"] == "draft":
            continue
        key = entry["id"]
        if key in claims:
            raise ValueError(f"Duplicate claim {key}")
        refs = [entry["source"]]
        if entry.get("additional_source"):
            refs.append(entry["additional_source"])
        for ref in refs:
            if ref not in registered:
                raise ValueError(f"Unknown source {ref} for {key}")
        content = json.dumps(entry, sort_keys=True, ensure_ascii=False, default=str)
        claims[key] = {
            "source_ids": refs,
            "content_sha256": sha256(content.encode()).hexdigest(),
            "source_checked": str(entry["checked_at"]),
            "section": entry.get("evidence", {}).get("section"),
            "status": entry["review_status"],
        }
    return {"version": 1, "sources": registered, "claims": claims}


def check_ledger(catalog, ledger):
    if ledger_for(catalog) != ledger:
        raise ValueError("Library changed without a matching claim ledger. Review the changes before regenerating it.")
