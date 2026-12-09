from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import links
from app.auth import tokens
from app.config import settings
from app.models import (
    Account,
    Branch,
    LinkPurpose,
    Person,
    PersonOrigin,
    SingleUseLink,
    Vouch,
)
from app.privacy import base_trusted, counted_person
from app.profile.service import CLAIM_WAITING, claim_pending

LINK_TTL = timedelta(days=7)
MAX_OPEN_LINKS = 3
MAX_VOUCHES_GIVEN = 10


class TrustError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def _my_person(session: Session, account: Account) -> Person | None:
    return session.get(Person, account.person_id) if account.person_id else None


def _need_person(session: Session, account: Account) -> Person:
    person = _my_person(session, account)
    if person is None:
        raise TrustError(409, "create your profile first")
    return person


def _open_links(session: Session, person_id: int) -> int:
    return session.scalar(
        select(func.count(SingleUseLink.id)).where(
            SingleUseLink.person_id == person_id,
            SingleUseLink.purpose == LinkPurpose.vouch,
            SingleUseLink.used_at.is_(None),
            SingleUseLink.expires_at > tokens.utcnow(),
        )
    )


def _given_count(session: Session, person_id: int) -> int:
    return session.scalar(
        select(func.count(Vouch.id)).where(
            Vouch.voucher_person_id == person_id, Vouch.withdrawn_at.is_(None)
        )
    )


def trust_via(origin: PersonOrigin, verified_at: object, counted: bool) -> str | None:
    if origin != PersonOrigin.self_service:
        return origin.value
    if verified_at is not None:
        return "staff"
    return "vouch" if counted else None


def trust_status(session: Session, account: Account) -> dict:
    person = _my_person(session, account)
    if person is None:
        return {"counted": False, "via": None, "vouches_received": 0,
                "vouches_given": 0, "open_links": 0}
    counted = bool(
        session.scalar(select(counted_person()).select_from(Person).where(Person.id == person.id))
    )
    received = session.scalar(
        select(func.count(Vouch.id)).where(
            Vouch.vouchee_person_id == person.id, Vouch.withdrawn_at.is_(None)
        )
    )
    return {
        "counted": counted,
        "via": trust_via(person.origin, person.verified_at, counted),
        "vouches_received": received,
        "vouches_given": _given_count(session, person.id),
        "open_links": _open_links(session, person.id),
    }


def create_vouch_link(session: Session, account: Account) -> tuple[str, object]:
    # Lock the person row so concurrent creates can't exceed the open-link cap.
    person = _need_person(session, account)
    session.execute(select(Person.id).where(Person.id == person.id).with_for_update())
    if claim_pending(session, person.id):
        raise TrustError(409, CLAIM_WAITING)
    if _open_links(session, person.id) >= MAX_OPEN_LINKS:
        raise TrustError(429, "too many open vouch links")
    raw = links.issue(session, LinkPurpose.vouch, person.id, account.id, LINK_TTL)
    return f"{settings.public_base_url}/vouch#token={raw}", tokens.utcnow() + LINK_TTL


def preview(session: Session, raw: str) -> dict:
    link = links.peek(session, LinkPurpose.vouch, raw)
    if link is None:
        raise TrustError(400, "link invalid or expired")
    vouchee = session.get(Person, link.person_id)
    branch = session.get(Branch, vouchee.branch_id)
    return {"display_name": vouchee.display_name, "batch_year": vouchee.batch_year,
            "branch_code": branch.code}


def confirm(session: Session, account: Account, raw: str) -> None:
    link = links.peek(session, LinkPurpose.vouch, raw)
    if link is None:
        raise TrustError(400, "link invalid or expired")
    voucher = _need_person(session, account)
    vouchee = session.get(Person, link.person_id)
    if voucher.id == vouchee.id:
        raise TrustError(422, "you can't vouch for yourself")
    if claim_pending(session, voucher.id):
        # an unverified claimant must not lend a pre-loaded record's trust to anyone
        raise TrustError(409, CLAIM_WAITING)
    trusted = session.scalar(
        select(base_trusted()).select_from(Person).where(Person.id == voucher.id)
    )
    if not trusted:
        raise TrustError(422, "only pre-loaded or staff-verified profiles can vouch")
    if (voucher.branch_id != vouchee.branch_id
            or abs(voucher.batch_year - vouchee.batch_year) > 1):
        raise TrustError(422, "you can only vouch for batchmates in your branch (±1 year)")
    # Serialise this voucher's vouches so the cap and duplicate checks are race-free.
    session.execute(select(Person.id).where(Person.id == voucher.id).with_for_update())
    if _given_count(session, voucher.id) >= MAX_VOUCHES_GIVEN:
        raise TrustError(422, "you've reached the limit of 10 vouches")
    existing = session.scalar(
        select(Vouch.id).where(
            Vouch.voucher_person_id == voucher.id,
            Vouch.vouchee_person_id == vouchee.id,
            Vouch.withdrawn_at.is_(None),
        )
    )
    if existing is not None:
        raise TrustError(409, "you've already vouched for them")
    if links.consume(session, LinkPurpose.vouch, raw, account.id) is None:
        raise TrustError(400, "link invalid or expired")
    session.add(Vouch(voucher_person_id=voucher.id, vouchee_person_id=vouchee.id))
    session.flush()


def vouches_given(session: Session, account: Account) -> list[dict]:
    person = _my_person(session, account)
    if person is None:
        return []
    rows = session.execute(
        select(Vouch, Person)
        .join(Person, Person.id == Vouch.vouchee_person_id)
        .where(Vouch.voucher_person_id == person.id, Vouch.withdrawn_at.is_(None))
        .order_by(Vouch.created_at.desc(), Vouch.id.desc())
    ).all()
    return [{"vouch_id": v.id, "display_name": p.display_name, "batch_year": p.batch_year,
             "created_at": v.created_at} for v, p in rows]


def withdraw(session: Session, account: Account, vouch_id: int) -> None:
    person = _my_person(session, account)
    vouch = session.get(Vouch, vouch_id)
    if (person is None or vouch is None or vouch.voucher_person_id != person.id
            or vouch.withdrawn_at is not None):
        raise TrustError(404, "not found")
    vouch.withdrawn_at = tokens.utcnow()
    session.flush()


# ---- staff review of self-service profiles ----

STAFF_LIST_LIMIT = 200


def _staff_rows(session: Session, *where) -> list[dict]:
    counted = counted_person().label("counted")
    rows = session.execute(
        select(Person, Branch.code, Account.email, counted)
        .join(Branch, Branch.id == Person.branch_id)
        .outerjoin(Account, Account.person_id == Person.id)
        .where(*where)
        .order_by(Person.created_at.desc(), Person.id.desc())
        .limit(STAFF_LIST_LIMIT)
    ).all()
    return [
        {
            "person_id": p.id, "display_name": p.display_name, "batch_year": p.batch_year,
            "branch_code": code, "origin": p.origin.value, "email": email,
            "counted": bool(c), "via": trust_via(p.origin, p.verified_at, bool(c)),
            "created_at": p.created_at,
        }
        for p, code, email, c in rows
    ]


def staff_people(session: Session, state: str, branch_code: str | None) -> list[dict]:
    where = []
    if branch_code is not None:
        if session.scalar(select(Branch.id).where(Branch.code == branch_code)) is None:
            raise TrustError(422, "unknown branch")
        where.append(Branch.code == branch_code)
    if state == "pending":
        where += [Person.origin == PersonOrigin.self_service, ~counted_person()]
    elif state == "verified":
        where.append(Person.verified_at.is_not(None))
    return _staff_rows(session, *where)


def _self_service_person(session: Session, person_id: int) -> Person:
    person = session.get(Person, person_id)
    if person is None:
        raise TrustError(404, "not found")
    if person.origin != PersonOrigin.self_service:
        raise TrustError(422, "only self-service profiles need verification")
    return person


def set_verified(session: Session, staff: Account, person_id: int, verified: bool) -> dict:
    person = _self_service_person(session, person_id)
    if verified:
        if person.verified_at is None:
            person.verified_at = tokens.utcnow()
            person.verified_by_account_id = staff.id
    else:
        person.verified_at = None
        person.verified_by_account_id = None
    session.flush()
    return _staff_rows(session, Person.id == person_id)[0]
