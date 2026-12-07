from app.domain.seating import seat_assignment


def test_three_men_one_woman_puts_woman_in_front():
    front, ok = seat_assignment("M", [("a", "M"), ("b", "F"), ("c", "M"), ("d", "M")], [1, 3])
    assert (front, ok) == ("b", True)


def test_two_and_two_is_invalid():
    _, ok = seat_assignment("M", [("a", "M"), ("b", "F"), ("c", "M"), ("d", "F")], [1, 3])
    assert ok is False


def test_four_women_front_is_first_pickup():
    front, ok = seat_assignment("M", [("a", "F"), ("b", "F"), ("c", "F"), ("d", "F")], [1, 3])
    assert (front, ok) == ("a", True)


def test_front_prefers_driver_gender():
    front, ok = seat_assignment("F", [("a", "M"), ("b", "F")], [1, 3])
    assert (front, ok) == ("b", True)


def test_no_passengers():
    assert seat_assignment("M", [], [1, 3]) == (None, True)
