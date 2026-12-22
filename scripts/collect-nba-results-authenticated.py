#!/usr/bin/env python3
"""Use normal authenticated GitHub metadata requests without changing the frozen loader.
Token is scoped to gh API metadata calls; raw assets use the original downloader.
"""
import importlib.util
import os
import pathlib
import subprocess

def main():
    spec=importlib.util.spec_from_file_location("frozen_nba_collector",pathlib.Path(__file__).with_name("collect-nba-sdv-history.py"))
    collector=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(collector)
    original=collector.fetch
    paths={f"https://api.github.com/repos/{collector.SOURCE}/releases/tags/{tag}":f"repos/{collector.SOURCE}/releases/tags/{tag}" for tag in collector.TAGS.values()}
    if not os.environ.get("GH_TOKEN"):
        raise RuntimeError("Read-only GitHub workflow authentication unavailable")
    def fetch(url,limit):
        if url not in paths:
            # No Authorization header is ever forwarded to release assets.
            return original(url,limit)
        env={**os.environ,"GH_HOST":"github.com","GH_PROMPT_DISABLED":"1"}
        result=subprocess.run(["gh","api","--hostname","github.com","--method","GET",paths[url]],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=60,check=False)
        if result.returncode:
            raise RuntimeError("Authenticated release metadata unavailable; no retry")
        if len(result.stdout)>limit:
            raise ValueError("Source exceeds size bound")
        return result.stdout
    collector.fetch=fetch
    collector.main()

if __name__=="__main__":
    main()
