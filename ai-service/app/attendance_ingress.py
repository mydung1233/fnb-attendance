import asyncio
import hashlib
import hmac
import ipaddress
import os
import re
import time

from fastapi import Request

PATH = "/attendance-finalize"
MAX_AGE = 10
MAX_BODY = 4096


def direct_public_ipv4(request: Request):
    if request.url.scheme != "https" or request.client is None:
        return None
    try:
        address = ipaddress.IPv4Address(request.client.host)
    except ValueError:
        return None
    return str(address) if address.is_global and not address.is_multicast else None


def verified_metadata(key, body, authorization, source, timestamp, challenge, proof, now):
    if not re.fullmatch(r"[0-9a-f]{64}", key) or not re.fullmatch(r"[0-9a-f]{64}", proof):
        return False
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", challenge) or not re.fullmatch(r"[0-9]{10}", timestamp):
        return False
    if len(authorization) > 8192 or not re.fullmatch(r"Bearer [\w-]+\.[\w-]+\.[\w-]+", authorization, re.ASCII):
        return False
    try:
        ipv4 = ipaddress.IPv4Address(source)
    except ValueError:
        return False
    if not ipv4.is_global or ipv4.is_multicast or str(ipv4) != source or not 0 <= now - int(timestamp) <= MAX_AGE:
        return False
    canonical = "\n".join(("v1", "POST", PATH, hashlib.sha256(body).hexdigest(),
                           hashlib.sha256(authorization.encode()).hexdigest(), source, timestamp, challenge))
    expected = hmac.new(key.encode(), canonical.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, proof)


async def read_body(request: Request):
    body = bytearray()
    async with asyncio.timeout(5):
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BODY:
                return None
            body.extend(chunk)
    return bytes(body)


def signed_request(request, body):
    def single(name):
        values = request.headers.getlist(name)
        return values[0] if len(values) == 1 else ""

    if request.url.query or single("content-type") != "application/json":
        return False
    return verified_metadata(os.environ.get("ATTENDANCE_SIGNING_KEY", ""), body, single("authorization"),
                             single("x-attendance-ip"), single("x-attendance-time"),
                             single("x-attendance-challenge"), single("x-attendance-proof"), int(time.time()))
