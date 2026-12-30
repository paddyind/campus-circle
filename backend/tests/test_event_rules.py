"""Who may take part in an event."""
import unittest
from datetime import date, datetime, timedelta, timezone

from app.auth.middleware import PUBLIC_NOTICES
from app.core.event_rules import closed_reason, grade_number, guest_problems, needs_a_parent, person_problems, place_problems
from app.core.membership import may_use

NOW = datetime(2027, 1, 1, tzinfo=timezone.utc)
EVENT = {"start_time": NOW + timedelta(days=30), "audience": "open", "min_age": 8, "max_age": 13, "min_grade": 3, "max_grade": 8,
         "max_registrations": 10, "max_per_school": 2}
EVENT_ID = "bbbbbbbb-0000-4000-8000-000000000005"


class EventRulesTest(unittest.TestCase):
    def test_grade(self):
        for name, number in (("Grade 5", 5), ("10 B", 10), ("LKG", None), ("Grade 0", None), ("Batch 2026", None), (None, None)):
            self.assertEqual(grade_number(name), number, name)

    def test_age_counts_on_the_day_of_the_event(self):
        self.assertFalse(person_problems(EVENT, date(2019, 1, 31), "Grade 3"))  # turns 8 on the day
        self.assertTrue(person_problems(EVENT, date(2019, 2, 1), "Grade 3"))

    def test_missing_details_are_not_let_through(self):
        self.assertEqual(len(person_problems(EVENT, None, None)), 2)
        self.assertFalse(person_problems({"start_time": NOW}, None, None))  # no rules

    def test_one_sided_rules(self):
        event = {"start_time": NOW, "min_age": None, "max_age": None, "min_grade": 6, "max_grade": None}
        self.assertIn("6 and up", person_problems(event, None, "Grade 5")[0])
        self.assertFalse(person_problems(event, None, "Grade 12"))

    def test_closed(self):
        self.assertIsNone(closed_reason(EVENT, NOW))
        self.assertTrue(closed_reason({**EVENT, "application_deadline": NOW - timedelta(seconds=1)}, NOW))
        self.assertTrue(closed_reason(EVENT, NOW + timedelta(days=30)))

    def test_schools(self):
        self.assertFalse(guest_problems(EVENT, None))
        self.assertTrue(guest_problems({**EVENT, "audience": "school"}, "demo-bhis"))
        invited = {**EVENT, "invited_tenants": ["demo-bhis"]}
        self.assertFalse(guest_problems(invited, "demo-bhis"))
        self.assertTrue(guest_problems(invited, None))

    def test_places(self):
        self.assertFalse(place_problems(EVENT, 9, 1))
        self.assertTrue(place_problems(EVENT, 10))
        self.assertTrue(place_problems(EVENT, 5, 2))
        self.assertFalse(place_problems(EVENT, 5))  # the limit per school is not for the host's own members

    def test_parent(self):
        self.assertTrue(needs_a_parent(None))
        self.assertFalse(needs_a_parent(date(1990, 1, 1)))


class DoorsTest(unittest.TestCase):
    def test_only_notices_are_public(self):
        for path in ("/api/open-events", f"/api/open-events/demo-circle/{EVENT_ID}"):
            self.assertTrue(PUBLIC_NOTICES.fullmatch(path), path)
        for path in ("/api/open-events/mine", f"/api/open-events/demo-circle/{EVENT_ID}/me", f"/api/open-events/mine/demo-circle/{EVENT_ID}/files",
                     f"/api/open-events/../{EVENT_ID}", "/api/open-events/", "/api/events/"):
            self.assertFalse(PUBLIC_NOTICES.fullmatch(path), path)

    def test_guests_reach_nothing_of_a_school(self):
        self.assertTrue(may_use("POST", f"/api/open-events/demo-circle/{EVENT_ID}/apply", None))
        for path in ("/api/events/", "/api/applications/", "/api/users/me/children", "/api/open-eventsX"):
            self.assertFalse(may_use("GET", path, None), path)


if __name__ == "__main__":
    unittest.main()
