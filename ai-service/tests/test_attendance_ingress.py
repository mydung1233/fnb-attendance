import asyncio
from unittest.mock import Mock

import pytest
from httpx import ASGITransport, AsyncClient

from app.attendance_ingress import PATH, verified_metadata
from app.direct_https import app as direct_app
from app.enrollment import create_enrollment_app

FIELDS = dict(key="a" * 64, body=b"{}", authorization="Bearer aaa.bbb.ccc", source="8.8.4.4",
              timestamp="1796515200", challenge="b" * 32,
              proof="e814010d858765c922d9c33430de954d4efbbe5ba3197438bb7a7085b2ec523f", now=1796515210)


def test_accepts_worker_signature_at_boundary():
    assert verified_metadata(**FIELDS)


@pytest.mark.parametrize("change", [dict(body=b'{"gps":0}'), dict(authorization="Bearer aaa.ddd.ccc"),
    dict(source="8.8.8.8"), dict(challenge="c" * 32), dict(timestamp="1796515201"),
    dict(now=1796515211), dict(now=1796515199), dict(proof=""), dict(key="")])
def test_rejects_modified_or_expired_proof(change):
    assert not verified_metadata(**(FIELDS | change))


def test_unsigned_direct_request_never_authenticates_or_writes():
    identify = Mock()
    persist = Mock()
    app = create_enrollment_app(models=Mock(), identify=identify, persist=persist)
    async def send():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://localhost") as client:
            return await client.post(PATH, json={}, headers={"X-Attendance-IP": "8.8.4.4"})

    response = asyncio.run(send())
    assert response.status_code == 401
    identify.assert_not_called()
    persist.assert_not_called()


@pytest.mark.parametrize(("scheme", "peer", "status"), [
    ("https", "8.8.8.8", 503),
    ("http", "8.8.8.8", 403),
    ("https", "192.168.1.10", 403),
    ("https", "100.64.0.1", 403),
    ("https", "2001:4860::1", 403),
    ("https", "224.0.0.1", 403),
])
def test_direct_listener_uses_peer_and_keeps_writes_disabled(scheme, peer, status):
    async def send():
        transport = ASGITransport(app=direct_app, client=(peer, 30300))
        async with AsyncClient(transport=transport, base_url=f"{scheme}://test") as client:
            return await client.post(PATH, headers={"X-Forwarded-For": "8.8.4.4",
                                                   "X-Forwarded-Proto": "https"})

    assert asyncio.run(send()).status_code == status
