import re

from app.domain.models import Route
from app.domain.evaluate import evaluate
from app.public import to_public
from tests.conftest import make_problem, matrix_for


def test_public_plan_hides_private_data():
    p = make_problem(
        [("a", "M", (32.84017, -117.16023)), ("b", "M", (32.84521, -117.16511))],
        [("d1", "M", (32.86001, -117.17003), 4)],
    )
    p.requests[0].pickup.address = "1234 Secret St, San Diego"
    plan = evaluate(p, [Route(driver_id="d1", request_ids=["a", "b"])], matrix_for(p))
    pub = to_public(p, plan)
    raw = pub.model_dump_json()
    assert "555-" not in raw  # phones
    assert "Secret" not in raw
    # Student positions are rounded; the church (public address) keeps its exact pin.
    assert not re.search(r"\d\.\d{4,}", pub.model_dump_json(include={"routes", "unassigned_names"}))
    assert pub.routes[0].driver_name == "司机d1"
    assert [s.name for s in pub.routes[0].stops] == ["学生a", "学生b"]
    lat = pub.routes[0].stops[0].lat
    assert abs(lat - 32.84017) < 0.003
