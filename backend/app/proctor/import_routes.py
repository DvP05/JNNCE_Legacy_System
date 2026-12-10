from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE, PILOT_BRANCH_SHORT
from app.auth.deps import current_staff
from app.db import get_session
from app.models import Account
from app.proctor import importer

router = APIRouter(prefix="/api/staff/proctor-import")

PILOT_BRANCH = PILOT_BRANCH_CODE
TEMPLATE_DIR = Path(__file__).parent / "templates"
TEMPLATES = {"proctors.csv": "text/csv", "sample-proctors.csv": "text/csv"}


def _branch_missing() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail=f"The {PILOT_BRANCH_SHORT} branch is not set up on this server. Ask the administrator.",
    )


@router.get("/template/{name}")
def template(name: str, _staff: Account = Depends(current_staff)):
    if name not in TEMPLATES:
        raise HTTPException(status_code=404, detail="not found")
    return FileResponse(TEMPLATE_DIR / name, media_type=TEMPLATES[name], filename=name)


async def _read(files: list[UploadFile]) -> tuple[list[tuple[str, bytes]], str]:
    out: list[tuple[str, bytes]] = []
    for f in files[:4]:
        data = await f.read(importer.MAX_FILE_BYTES + 1)
        out.append((f.filename or "upload", data))
    return out, ", ".join(n for n, _ in out)[:255]


@router.post("/preview")
async def preview(
    files: list[UploadFile],
    _staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
):
    uploads, _ = await _read(files)
    try:
        return importer.preview_proctor_import(session, PILOT_BRANCH, uploads).as_dict()
    except importer.BranchMissing:
        raise _branch_missing() from None


@router.post("/commit")
async def commit(
    files: list[UploadFile],
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
):
    uploads, names = await _read(files)
    try:
        return importer.commit_proctor_import(
            session, staff, PILOT_BRANCH, uploads, names
        ).as_dict()
    except importer.BranchMissing:
        raise _branch_missing() from None
