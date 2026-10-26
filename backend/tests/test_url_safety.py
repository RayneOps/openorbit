import pytest

from app.security.url_safety import UnsafeURLError, assert_safe_url, validate_url_syntax


@pytest.mark.parametrize("url", [
    "file:///etc/passwd",
    "ftp://example.com/x",
    "http://localhost/admin",
    "http://127.0.0.1:80/",
    "http://10.0.0.5/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://metadata.google.internal/",
    "http://printer.local/",
    "http://user:pass@example.com/",
    "http://example.com:22/",
    "http://intranet/",
    "http://100.64.0.1/",
    "",
])
def test_rejects_unsafe_urls(url):
    with pytest.raises(UnsafeURLError):
        validate_url_syntax(url)


@pytest.mark.parametrize("url", ["https://example.com/apply", "http://sub.example.org:8080/x?y=1"])
def test_accepts_public_urls(url):
    validate_url_syntax(url)


async def test_dns_resolution_to_private_ip_is_blocked(monkeypatch):
    import asyncio
    import socket

    async def fake_getaddrinfo(host, port, **_):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.1.2.3", port))]

    loop = asyncio.get_running_loop()
    monkeypatch.setattr(loop, "getaddrinfo", fake_getaddrinfo)
    with pytest.raises(UnsafeURLError):
        await assert_safe_url("https://rebind.example.com/")
