from datetime import datetime
from zoneinfo import ZoneInfo

from app.signups import export_url, parse_signups

LA = ZoneInfo("America/Los_Angeles")
HEAD = "Timestamp,名字,联系方式（电话 or 微信号）,你想参加的活动,周六教会团契你想要carpool吗？,接送地址,反馈,你想参加周六团契吗？,周日主日来教会你需要carpool吗？,接送地址,你想参加周天的主日吗？,性别,,备注"
CSV = "\n".join([
    HEAD,
    '11/28/2026 10:00:00,旧周,858-000-0000,,是,Old St,,,,,,男,,',                     # before this week's reset
    '11/30/2026 09:00:00,陈一,858-111-2222,,是,"9500 Gilman Dr, La Jolla",,,我需要ride！,Revelle,,男,,',
    '11/30/2026 10:00:00,林二,wechat_lin,,我自己过去！,,,,我需要ride！,"3300 Nobel Dr, San Diego",,女,,',
    '12/01/2026 08:00:00,黄三,(858) 333-4444,,我报名4:30pm到教会的ride！（推荐）,Muir College,,,我自己过去！,,,,,',
    '12/02/2026 08:00:00,陈一,858-111-2222,,否,,,,我需要ride！,Sixth College,,男,,',  # resubmits: latest wins
])
NOW = datetime(2026, 12, 3, 12, tzinfo=LA)  # week of Sat 12/5, reset at Sun 11/29 18:00 → Sun 12/6 18:00


def test_export_url_from_edit_link():
    assert export_url("https://docs.google.com/spreadsheets/d/AbC_12-x/edit#gid=77") == \
        "https://docs.google.com/spreadsheets/d/AbC_12-x/export?format=csv&gid=77"
    assert export_url("https://docs.google.com/spreadsheets/d/AbC/edit") == "https://docs.google.com/spreadsheets/d/AbC/export?format=csv"


def test_only_this_week_latest_per_contact():
    rows = parse_signups(CSV, NOW)
    assert [r.name for r in rows] == ["林二", "黄三", "陈一"]
    chen = rows[2]
    assert chen.bible_study is None  # latest answer: 否
    assert chen.sunday_service == "Sixth College"


def test_fields_mapped():
    rows = {r.name: r for r in parse_signups(CSV, NOW)}
    assert rows["林二"].contact == "wechat_lin" and rows["林二"].gender == "F"
    assert rows["林二"].bible_study is None and rows["林二"].sunday_service == "3300 Nobel Dr, San Diego"
    assert rows["黄三"].bible_study == "Muir College" and rows["黄三"].gender is None  # gender left blank


def test_missing_columns_raise_clear_error():
    import pytest

    with pytest.raises(ValueError, match="名字"):
        parse_signups("Timestamp,foo\n11/30/2026 09:00:00,x", NOW)


def test_ride_without_address_is_kept_with_blank_address():
    csv_text = HEAD + "\n" + '11/30/2026 09:00:00,周四,858-4,,我需要ride！,,,,,,,女,,'
    (r,) = parse_signups(csv_text, NOW)
    assert r.bible_study == ""
