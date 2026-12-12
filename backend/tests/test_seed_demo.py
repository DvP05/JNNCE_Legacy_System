from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Account, Branch, Consent, ConsentPurpose, Person, Proctor, ProctorMentee, RoadmapStep,
    StudentTarget, StudentUsn,
)
from app.path.gap_radar import gap_radar, usable_target_roles
from app.pilot.usn import is_valid_usn
from app.proctor.views import mentee_rows
from app.seed import seed_demo, seed_proctor_demo


def _counts(session: Session) -> tuple:
    return tuple(
        session.scalar(select(func.count()).select_from(m))
        for m in (Proctor, ProctorMentee, Account, Person, StudentTarget, RoadmapStep,
                  StudentUsn, Consent)
    )


@pytest.fixture
def demo(session):
    seed_demo(session)
    out = seed_proctor_demo(session)
    session.commit()
    return out


def test_counts_and_idempotent(session, demo):
    assert demo["proctors"] == 4 and demo["students"] == 32 and demo["sharing"] == 26
    first = _counts(session)
    seed_proctor_demo(session)
    session.commit()
    assert _counts(session) == first


def test_every_student_target_usable_and_radar_available(session, demo):
    usable = {r.key for r in usable_target_roles(session, "CSE")}
    accounts = session.scalars(
        select(Account).where(Account.email.like("student%@example.com"))
    ).all()
    assert len(accounts) == 32
    year = datetime.now(UTC).year
    for a in accounts:
        p = session.get(Person, a.person_id)
        assert year <= p.batch_year <= year + 3
        radar = gap_radar(session, p)
        assert radar.available and radar.target_role_key in usable
        assert 3 <= session.scalar(
            select(func.count()).select_from(RoadmapStep).where(RoadmapStep.person_id == p.id)
        ) <= 8
        usn = session.scalar(select(StudentUsn.usn).where(StudentUsn.person_id == p.id))
        assert is_valid_usn(usn) and not usn.endswith(("001", "002", "003", "004"))
        assert session.scalar(
            select(func.count()).select_from(Consent).where(
                Consent.person_id == p.id, Consent.purpose == ConsentPurpose.profile_storage
            )
        ) == 1
    assert session.scalar(
        select(func.count()).select_from(RoadmapStep).where(RoadmapStep.entity_id.is_not(None))
    ) > 0


def test_proctor_sees_exactly_their_mentees(session, demo):
    shared = 0
    cutoff = datetime.now(UTC) - timedelta(days=30)
    recent = 0
    for n in range(1, 5):
        pr = session.scalar(select(Proctor).where(Proctor.email == f"proctor{n}@example.com"))
        rows = mentee_rows(session, pr.id)
        assert len(rows) == 8
        shared += sum(r.shared for r in rows)
        recent += sum(1 for r in rows if r.last_discussed_at and r.last_discussed_at >= cutoff)
        for r in rows:
            assert r.shared == (r.display_name is not None)
    assert shared == 26 and recent == 10


def test_adds_seniors_on_empty_branch(session):
    session.add(Branch(code="CSE", name="Computer Science and Engineering"))
    session.flush()
    seed_proctor_demo(session)
    session.commit()
    assert len(usable_target_roles(session, "CSE")) >= 2
    assert _counts(session)[1] == 32


def test_refuses_in_production(monkeypatch):
    from app import seed
    from app.config import settings

    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr("sys.argv", ["seed", "--demo"])
    with pytest.raises(SystemExit):
        seed.main()


def test_growth_demo_cards_and_letters_idempotent(session, demo):
    from app.growth.cards import public_card
    from app.growth.letters import for_role
    from app.models import LetterStatus, TimeCapsuleLetter
    from app.seed import DEMO_ALUMNI, seed_growth_demo

    assert seed_growth_demo(session) == {"alumni": 2, "letters": 3}
    session.commit()

    def snap():
        return (
            session.scalar(select(func.count()).select_from(Account)),
            session.scalar(select(func.count()).select_from(Consent)),
            session.scalar(select(func.count()).select_from(TimeCapsuleLetter)),
        )

    first = snap()
    seed_growth_demo(session)
    session.commit()
    assert snap() == first

    for *_, slug in DEMO_ALUMNI:
        assert public_card(session, slug).slug == slug
    letters = session.scalars(select(TimeCapsuleLetter)).all()
    assert len(letters) == 3 and {lt.status for lt in letters} == {LetterStatus.published}
    assert sorted(lt.open_semester for lt in letters) == [3, 5, 7]

    student = session.scalar(select(Account).where(Account.email == "student01@example.com"))
    out = for_role(session, student, "software-engineer")
    assert len(out.letters) + (1 if out.teaser else 0) >= 1


def test_step_titles_say_learn_not_get(session, demo):
    titles = session.scalars(select(RoadmapStep.title)).all()
    assert titles and not any(t.startswith("Get ") for t in titles)
    assert any(t.startswith("Learn ") for t in titles)
