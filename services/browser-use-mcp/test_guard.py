from guard import allowed_domains, host_allowed, private_host, reject_task

def test_allowlist_matches_the_public_host():
    domains = ["example.com"]
    assert host_allowed("example.com", domains)
    assert host_allowed("www.example.com", domains)
    assert not host_allowed("evil.example.com", domains)
    assert host_allowed("docs.example.com", ["*.example.com"])


def test_private_hosts_are_refused():
    assert private_host("127.0.0.1")
    assert private_host("localhost")
    assert private_host("169.254.169.254")
    assert not private_host("example.com")


def test_browser_task_needs_an_allowed_public_url():
    domains = ["example.com"]
    assert "allowlist" in reject_task("Open https://wikipedia.org", domains)
    assert "https URL" in reject_task("Open the competitor website", domains)
    assert "password" in reject_task("Open https://example.com and type the password", domains).lower()
    assert reject_task("Open https://example.com and tell me the heading.", domains) == ""
    assert "allowed domains" in reject_task("Open https://example.com", [])


def test_allowed_domains_come_from_the_pbmp_setting():
    assert allowed_domains({"PBMP_BROWSER_ALLOWED_DOMAINS": " Example.COM, https://docs.example.com/path "}) == [
        "example.com",
        "docs.example.com",
    ]
