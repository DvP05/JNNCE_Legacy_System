import pytest
from sqlalchemy.exc import IntegrityError

from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    LinkSendMode,
    Person,
    PersonContact,
)
from app.pilot.usn import is_valid_usn, normalize_usn, usn_hmac
from tests.test_pathway_service import make_branch, make_person


def test_normalize_and_validate_usn():
    assert normalize_usn(" 4jn22 cd001 ") == "4JN22CD001"
    assert is_valid_usn("4JN22CD001")
    assert not is_valid_usn("JN19CS001")
    assert not is_valid_usn("4JN19CD01")


def test_usn_hmac_is_stable_and_not_plaintext():
    assert usn_hmac("4jn22cd001") == usn_hmac("4JN22CD001")
    assert "4JN22CD001" not in usn_hmac("4JN22CD001")
    assert len(usn_hmac("4JN22CD001")) == 64


def test_person_contact_unique_per_branch(session):
    b = make_branch(session)
    p1 = make_person(session, b, "A")
    p2 = make_person(session, b, "B")
    session.add(PersonContact(person_id=p1.id, branch_id=b.id, usn="4JN22CD001"))
    session.flush()
    session.add(PersonContact(person_id=p2.id, branch_id=b.id, usn="4JN22CD001"))
    with pytest.raises(IntegrityError):
        session.flush()


def _claim(person_id, account_id, status=ClaimStatus.pending):
    return ClaimRequest(
        person_id=person_id,
        account_id=account_id,
        send_mode=LinkSendMode.shared,
        usn_matched=True,
        email_matched=False,
        status=status,
    )


def test_one_pending_claim_per_person(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    a1 = Account(email="a@x.com")
    a2 = Account(email="b@x.com")
    session.add_all([a1, a2])
    session.flush()
    session.add(_claim(p.id, a1.id))
    session.flush()
    session.add(_claim(p.id, a2.id, ClaimStatus.rejected))
    session.flush()  # non-pending duplicates are fine
    session.add(_claim(p.id, a2.id))
    with pytest.raises(IntegrityError):
        session.flush()


def test_contact_deleted_with_person(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    session.add(PersonContact(person_id=p.id, branch_id=b.id, usn="4JN22CD001"))
    session.commit()
    pid = p.id
    session.delete(session.get(Person, pid))
    session.commit()
    session.expire_all()
    assert session.get(PersonContact, pid) is None
