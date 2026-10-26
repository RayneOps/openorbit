"""SSRF protection. Every URL the backend fetches — user-submitted or crawled — passes through here.

A URL is allowed only if it is http(s), has no credentials, uses a standard port, and every IP
its hostname resolves to is a public address. Redirects are re-validated hop by hop (see fetcher).
"""

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit


class UnsafeURLError(ValueError):
    pass


_ALLOWED_SCHEMES = {"http", "https"}
_ALLOWED_PORTS = {None, 80, 443, 8080, 8443}
_BLOCKED_HOSTNAMES = {"localhost", "metadata.google.internal", "metadata", "instance-data"}
_BLOCKED_SUFFIXES = (".local", ".internal", ".localhost", ".lan", ".home", ".corp")


def _ip_is_public(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or (isinstance(ip, ipaddress.IPv4Address) and ip in ipaddress.ip_network("100.64.0.0/10"))
    )


def validate_url_syntax(url: str) -> tuple[str, int | None]:
    """Static checks. Returns (hostname, port). Raises UnsafeURLError."""
    if not url or len(url) > 2048:
        raise UnsafeURLError("URL is empty or too long")
    try:
        parts = urlsplit(url.strip())
        port = parts.port
    except ValueError as exc:
        raise UnsafeURLError(f"Malformed URL: {exc}") from None
    if parts.scheme.lower() not in _ALLOWED_SCHEMES:
        raise UnsafeURLError("Only http and https URLs are allowed")
    if parts.username or parts.password:
        raise UnsafeURLError("URLs with embedded credentials are not allowed")
    host = (parts.hostname or "").lower().rstrip(".")
    if not host:
        raise UnsafeURLError("URL has no host")
    if port not in _ALLOWED_PORTS:
        raise UnsafeURLError("Non-standard ports are not allowed")
    if host in _BLOCKED_HOSTNAMES or host.endswith(_BLOCKED_SUFFIXES):
        raise UnsafeURLError("Internal hostnames are not allowed")
    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None and not _ip_is_public(literal):
        raise UnsafeURLError("Private or reserved IP addresses are not allowed")
    if literal is None and "." not in host:
        raise UnsafeURLError("Single-label hostnames are not allowed")
    return host, port


async def assert_safe_url(url: str) -> str:
    """Full check including DNS resolution. Returns the stripped URL."""
    host, port = validate_url_syntax(url)
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, port or 443, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise UnsafeURLError("Host could not be resolved") from None
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if not _ip_is_public(ip):
            raise UnsafeURLError("Host resolves to a private or reserved address")
    return url.strip()
