from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from python_multipart.multipart import parse_options_header
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .face_service import MAX_IMAGE_BYTES, FaceService, VerificationError, log_diagnostic

MAX_REQUEST_BYTES = 2 * MAX_IMAGE_BYTES + 64 * 1024


class InMemoryMultipart(MultiPartParser):
    # The stream cap prevents any file from reaching the disk rollover size.
    spool_max_size = MAX_REQUEST_BYTES + 1


async def bounded_body(request: Request, max_bytes: int = MAX_REQUEST_BYTES):
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > max_bytes:
            raise HTTPException(413, detail={"code": "request_too_large"})
        yield chunk


async def read_pair(request: Request) -> tuple[bytes, bytes]:
    media_type, options = parse_options_header(request.headers.get("content-type", ""))
    if media_type != b"multipart/form-data":
        raise HTTPException(415, detail={"code": "multipart_required"})
    if not 1 <= len(options.get(b"boundary", b"")) <= 70:
        raise HTTPException(400, detail={"code": "invalid_multipart"})
    length = request.headers.get("content-length")
    if length is not None and (len(length) > 12
                               or (length.isascii() and length.isdecimal() and int(length) > MAX_REQUEST_BYTES)):
        raise HTTPException(413, detail={"code": "request_too_large"})

    try:
        form = await InMemoryMultipart(
            request.headers, bounded_body(request), max_files=2, max_fields=0,
        ).parse()
    except MultiPartException as error:
        raise HTTPException(400, detail={"code": "invalid_multipart"}) from error
    try:
        reference, capture = form.get("reference"), form.get("capture")
        if len(form.multi_items()) != 2 or not isinstance(reference, UploadFile) or not isinstance(capture, UploadFile):
            raise HTTPException(400, detail={"code": "reference_and_capture_required"})
        for name, upload in (("reference", reference), ("capture", capture)):
            if upload.size is None or upload.size > MAX_IMAGE_BYTES:
                raise HTTPException(413, detail={"code": "image_too_large", "image": name})
        return await reference.read(), await capture.read()
    finally:
        await form.close()


def create_app(service: FaceService | None = None) -> FastAPI:
    models = service if service is not None else FaceService()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        models.initialize()
        yield

    api = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    api.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

    @api.get("/health")
    def health():
        return models.health()

    @api.post("/verify")
    async def verify(request: Request):
        if request.client is None or request.client.host not in {"127.0.0.1", "::1"}:
            raise HTTPException(403, detail={"code": "loopback_required"})
        reference, capture = await read_pair(request)
        try:
            result = await run_in_threadpool(models.verify, reference, capture)
            if result.get("code") == "spoof_detected":
                return JSONResponse(status_code=422, content=result)
            return result
        except VerificationError as error:
            status = {
                "model_unavailable": 503, "image_too_large": 413, "inference_failed": 500,
            }.get(error.code, 422)
            detail = {"code": error.code}
            if error.image is not None:
                detail["image"] = error.image
            raise HTTPException(status, detail=detail) from error
        except Exception as error:
            log_diagnostic("verification", error)
            raise HTTPException(500, detail={"code": "inference_failed"}) from error

    return api


app = create_app()
