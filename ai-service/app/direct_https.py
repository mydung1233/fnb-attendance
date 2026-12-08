"""Optional direct TLS listener. The existing enrollment launcher remains unchanged."""

import argparse
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .attendance_ingress import PATH, direct_public_ipv4

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.post(PATH)
async def finalize_attendance(request: Request):
    if direct_public_ipv4(request) is None:
        return JSONResponse({"detail": "public_ipv4_required"}, status_code=403, headers={"Cache-Control": "no-store"})
    return JSONResponse({"detail": "attendance_disabled"}, status_code=503, headers={"Cache-Control": "no-store"})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", required=True)
    parser.add_argument("--port", type=int, default=8443)
    parser.add_argument("--certificate", required=True)
    parser.add_argument("--key", required=True)
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port, proxy_headers=False,
                ssl_certfile=args.certificate, ssl_keyfile=args.key, access_log=False)


if __name__ == "__main__":
    main()
