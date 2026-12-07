"""Who sits in front, and whether any full row of 3 mixes genders."""

from app.domain.models import Gender


def _rows_ok(back: list[Gender], layout: list[int]) -> bool:
    i = 0
    for size in layout[1:]:
        row = back[i : i + size]
        i += size
        if len(row) >= 3 and len(set(row)) > 1:
            return False
    return True


def seat_assignment(
    driver_gender: Gender, passengers: list[tuple[str, Gender]], layout: list[int]
) -> tuple[str | None, bool]:
    """Return (front-seat request id, every full 3-person row is single-gender).

    Passengers are in pickup order. layout[0] is the front passenger seat; the
    rest fill the back rows in order. Among valid choices prefer a front-seat
    passenger of the driver's gender, then the earliest pickup.
    """
    if not passengers:
        return None, True
    front_size = layout[0] if layout else 0
    choices: list[int | None] = list(range(len(passengers))) if front_size else [None]
    if front_size and len(passengers) <= sum(layout[1:]):
        choices.append(None)

    def back_of(choice: int | None) -> list[Gender]:
        return [g for i, (_, g) in enumerate(passengers) if i != choice]

    valid = [c for c in choices if _rows_ok(back_of(c), layout)]
    if not valid:
        first = choices[0]
        return (passengers[first][0] if first is not None else None), False
    same = [c for c in valid if c is not None and passengers[c][1] == driver_gender]
    pick = same[0] if same else next((c for c in valid if c is not None), None)
    return (passengers[pick][0] if pick is not None else None), True
