"""Windows Credential Manager storage for the development enrollment role."""

import ctypes
from ctypes import wintypes
import sys


TARGET = "fnb-attendance/bxsnyhzcewnzkpcvumlo/face_enrollment_login"
GENERIC = 1
PERSIST_LOCAL_MACHINE = 2  # Survives sign-out and reboot for this Windows user.
NOT_FOUND = 1168


class Credential(ctypes.Structure):
    _fields_ = [
        ("Flags", wintypes.DWORD), ("Type", wintypes.DWORD),
        ("TargetName", wintypes.LPWSTR), ("Comment", wintypes.LPWSTR),
        ("LastWritten", wintypes.FILETIME), ("CredentialBlobSize", wintypes.DWORD),
        ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)), ("Persist", wintypes.DWORD),
        ("AttributeCount", wintypes.DWORD), ("Attributes", ctypes.c_void_p),
        ("TargetAlias", wintypes.LPWSTR), ("UserName", wintypes.LPWSTR),
    ]


def _api():
    if sys.platform != "win32":
        raise OSError("Windows Credential Manager is unavailable")
    api = ctypes.WinDLL("advapi32", use_last_error=True)
    pointer = ctypes.POINTER(Credential)
    api.CredReadW.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(pointer))
    api.CredWriteW.argtypes = (pointer, wintypes.DWORD)
    api.CredDeleteW.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD)
    for name in ("CredReadW", "CredWriteW", "CredDeleteW"):
        getattr(api, name).restype = wintypes.BOOL
    api.CredFree.argtypes = (ctypes.c_void_p,)
    api.CredFree.restype = None
    return api


def read() -> str | None:
    api = _api()
    pointer = ctypes.POINTER(Credential)()
    if not api.CredReadW(TARGET, GENERIC, 0, ctypes.byref(pointer)):
        error = ctypes.get_last_error()
        if error == NOT_FOUND:
            return None
        raise ctypes.WinError(error)
    try:
        entry = pointer.contents
        return ctypes.string_at(entry.CredentialBlob, entry.CredentialBlobSize).decode("utf-8") or None
    finally:
        api.CredFree(pointer)


def write(password: str) -> None:
    api = _api()
    encoded = bytearray(password, "utf-8")
    blob = (ctypes.c_ubyte * len(encoded)).from_buffer(encoded)
    try:
        entry = Credential(Type=GENERIC, TargetName=TARGET, CredentialBlobSize=len(blob),
                           CredentialBlob=blob, Persist=PERSIST_LOCAL_MACHINE,
                           UserName="face_enrollment_login")
        if not api.CredWriteW(ctypes.byref(entry), 0):
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        ctypes.memset(blob, 0, len(blob))


def clear() -> bool:
    api = _api()
    if api.CredDeleteW(TARGET, GENERIC, 0):
        return True
    error = ctypes.get_last_error()
    if error == NOT_FOUND:
        return False
    raise ctypes.WinError(error)


if __name__ == "__main__":
    try:
        print("Saved enrollment password removed." if clear() else "No saved enrollment password.")
    except OSError:
        print("Unable to clear the enrollment password in Windows Credential Manager.", file=sys.stderr)
        raise SystemExit(1) from None
