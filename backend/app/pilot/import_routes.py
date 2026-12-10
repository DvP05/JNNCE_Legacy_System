from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE, PILOT_BRANCH_SHORT
from app.auth.deps import current_staff
from app.db import get_session
from app.models import Account, ImportBatch
from app.pilot import importer

router = APIRouter(prefix="/api/staff/import")

PILOT_BRANCH = PILOT_BRANCH_CODE
TEMPLATE_DIR = Path(__file__).parent / "templates"
TEMPLATES = {
    "legacy-import-template.xlsx": (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ),
    "people.csv": "text/csv",
    "events.csv": "text/csv",
    "sample-people.csv": "text/csv",
    "sample-events.csv": "text/csv",
}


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
    parsed = importer.parse_upload(uploads)
    try:
        return importer.preview_import(session, PILOT_BRANCH, parsed).as_dict()
    except importer.BranchMissing:
        raise _branch_missing() from None


@router.post("/commit")
async def commit(
    files: list[UploadFile],
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
):
    uploads, names = await _read(files)
    parsed = importer.parse_upload(uploads)
    try:
        return importer.commit_import(session, staff, PILOT_BRANCH, parsed, names).as_dict()
    except importer.BranchMissing:
        raise _branch_missing() from None


@router.get("/batches")
def batches(
    _staff: Account = Depends(current_staff), session: Session = Depends(get_session)
):
    rows = session.scalars(
        select(ImportBatch).order_by(ImportBatch.id.desc()).limit(20)
    )
    return [
        {
            "id": b.id,
            "filename": b.filename,
            "counts": b.counts,
            "created_at": b.created_at.isoformat(),
        }
        for b in rows
    ]
