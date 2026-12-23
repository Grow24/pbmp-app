"""Allowlist and task checks for the PBMP Browser Use service."""

import ipaddress
import os
import re
from urllib.parse import urlparse

BLOCKED_TASK = re.compile(
    r"\b(password|passcode|login|log in|sign in|sign-in|payment|pay now|credit card|cvv|upload)\b",
    re.I,
)
URL_RE = re.compile(r"https?://[^\s<>'\"]+", re.I)


def allowed_domains(env=None):
    source = env if env is not None else os.environ
    raw = str(source.get("PBMP_BROWSER_ALLOWED_DOMAINS") or "")
    hosts = []
    for part in raw.split(","):
        host = part.strip().lower().removeprefix("https://").removeprefix("http://").split("/")[0]
        host = host.split(":")[0]
        if host and host not in hosts:
            hosts.append(host)
    return hosts


def task_urls(task):
    return [match.group(0).rstrip(".,);]") for match in URL_RE.finditer(str(task or ""))]


def host_allowed(host, domains):
    name = str(host or "").lower().rstrip(".")
    bare = name[4:] if name.startswith("www.") else name
    for domain in domains:
        pattern = domain.lower().rstrip(".")
        if pattern.startswith("*."):
            suffix = pattern[2:]
            if name == suffix or name.endswith("." + suffix):
                return True
        elif name == pattern or bare == pattern or name == f"www.{pattern}":
            return True
    return False


def private_host(host):
    name = str(host or "").lower().rstrip(".")
    if name in {"localhost", "localhost.localdomain"} or name.endswith(".local"):
        return True
    try:
        ip = ipaddress.ip_address(name)
    except ValueError:
        return False
    return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast


def reject_task(task, domains):
    text = str(task or "").strip()
    if not text:
        return "A browser task is required."
    if not domains:
        return "Browser Use has no allowed domains. Set PBMP_BROWSER_ALLOWED_DOMAINS before opening a site."
    if BLOCKED_TASK.search(text):
        return "Browser Use will not log in, take a password, pay, or upload a file."
    urls = task_urls(text)
    if not urls:
        return "Include the public https URL to open."
    for url in urls:
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            return f"Browser Use refused {url}."
        if private_host(parsed.hostname) or not host_allowed(parsed.hostname, domains):
            return f"{parsed.hostname} is not on the Browser Use allowlist."
    return ""
