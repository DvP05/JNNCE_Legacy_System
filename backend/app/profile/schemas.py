from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models import Branch, Person, Visibility


class PersonOut(BaseModel):
    id: int
    display_name: str
    batch_year: int
    branch_code: str
    visibility: Visibility


def person_out(session: Session, person: Person) -> PersonOut:
    branch = session.get(Branch, person.branch_id)
    return PersonOut(
        id=person.id,
        display_name=person.display_name,
        batch_year=person.batch_year,
        branch_code=branch.code if branch else "",
        visibility=person.visibility,
    )
