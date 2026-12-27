#!/usr/bin/env python3
"""Authenticated metadata transport for the non-calibration private unified audit.
The locked collector, its validation, normalization, and replay remain unchanged.
"""
import importlib.util
import os
import pathlib
import urllib.request

def main():
    script = pathlib.Path(__file__).with_name("collect-nba-sdv-history.py")
    spec = importlib.util.spec_from_file_location("locked_nba_collector", script)
    collector = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(collector)
    original_fetch = collector.fetch
    metadata_urls = {
        f"https://api.github.com/repos/{collector.SOURCE}/releases/tags/{tag}"
        for tag in collector.TAGS.values()
    }
    token = os.environ.get("GITHUB_TOKEN")

    def fetch(url, limit):
        if not token or url not in metadata_urls:
            return original_fetch(url, limit)
        req = urllib.request.Request(url, headers={"User-Agent": "PropLock private research/1.0", "Accept": "*/*"})
        # Do not forward credentials to redirects, file downloads, or logs.
        req.add_unredirected_header("Authorization", "Bearer " + token)
        with urllib.request.urlopen(req, timeout=60) as res:
            raw = res.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("Source exceeds size bound")
        return raw

    collector.fetch = fetch
    collector.main()

if __name__ == "__main__":
    main()
