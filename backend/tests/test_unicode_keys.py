import pytest
from sqlalchemy import select

from app.entities import normalize_key
from app.models import Entity
from app.seed import seed_demo
from tests.test_pathway_service import make_branch
from tests.test_profile import BODY


def test_ascii_keys_unchanged(session):
    seed_demo(session)
    entities = session.scalars(select(Entity)).all()
    assert entities
    for e in entities:
        assert normalize_key(e.name) == e.key, (e.kind, e.name)
    assert normalize_key("C++") == "cpp"
    assert normalize_key("Node.js") == "node-js"
    assert normalize_key("Machine  Learning ") == "machine-learning"


def test_kannada_kept():
    assert normalize_key("ಕನ್ನಡ") == "ಕನ್ನಡ"
    assert normalize_key(" ಯಂತ್ರ  ಕಲಿಕೆ ") == "ಯಂತ್ರ-ಕಲಿಕೆ"
    assert normalize_key("Machine Learning ಯಂತ್ರ") == "machine-learning-ಯಂತ್ರ"


def test_nfkc_casefold():
    assert normalize_key("ＭＬ") == "ml"
    assert normalize_key("STRASSE") == normalize_key("straße")


@pytest.mark.parametrize("raw", ["!!!", "—"])
def test_punctuation_only_still_raises(raw):
    with pytest.raises(ValueError):
        normalize_key(raw)


def test_timeline_accepts_kannada_course(member_client, session):
    make_branch(session)
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    r = member_client.post("/api/me/events", json={"kind": "course", "name": "ಕನ್ನಡ"})
    assert r.status_code == 201, r.text
