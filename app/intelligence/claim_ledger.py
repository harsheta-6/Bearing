"""Versioned provenance for educational cards."""

from hashlib import sha256
import json
from urllib.parse import urlparse


def secure_source(link):
    url = urlparse(link)
    if url.scheme != "https" or not url.hostname or url.username or url.password:
        raise ValueError("Evidence sources require HTTPS URLs without credentials")
    return {"url": link, "host": url.hostname}


def fingerprint(entry):
    content = json.dumps(entry, sort_keys=True, ensure_ascii=False, default=str)
    return sha256(content.encode()).hexdigest()


def ledger_for(catalog):
    sources = catalog["sources"]
    registered = {}
    for key, link in sources.items():
        registered[key] = secure_source(link)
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
        claims[key] = {
            "source_ids": refs,
            "content_sha256": fingerprint(entry),
            "source_checked": str(entry["checked_at"]),
            "section": entry.get("evidence", {}).get("section"),
            "status": entry["review_status"],
        }
    myths = {}
    for entry in catalog["myths"]:
        question = entry["question"]
        if question in myths or not set(entry["links"]) <= claims.keys() or not entry["links"]:
            raise ValueError(f"Invalid myth claim links for {question}")
        refs = []
        for link in [entry["url"], *([entry["additional"]] if entry.get("additional") else [])]:
            checked = secure_source(link)
            key = next((key for key, source in registered.items() if source == checked), None)
            if key is None:
                key = "myth_" + fingerprint(link)
                registered[key] = checked
            refs.append(key)
        myths[question] = {
            "source_ids": refs,
            "content_sha256": fingerprint(entry),
            "source_checked": str(entry["checked_at"]),
            "status": "source_checked",
        }
    return {"version": 2, "sources": registered, "claims": claims, "myth_claims": myths}


def check_ledger(catalog, ledger):
    if ledger_for(catalog) != ledger:
        raise ValueError("Library changed without a matching claim ledger. Review the changes before regenerating it.")
