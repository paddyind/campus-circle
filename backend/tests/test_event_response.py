"""Events go out with UTC times, so the browser can show them in local time."""
import unittest
from datetime import datetime, timedelta, timezone

from app.api.events import _event_to_response

IST = timezone(timedelta(hours=5, minutes=30))


class EventResponseTest(unittest.TestCase):
    def test_all_times_are_utc_text(self):
        t = datetime(2027, 1, 13, 10, 0, tzinfo=IST)
        out = _event_to_response({"start_time": t, "end_time": None, "registration_cancellation_cutoff": t})
        self.assertEqual(out["start_time"], "2027-01-13T04:30:00Z")
        self.assertEqual(out["registration_cancellation_cutoff"], "2027-01-13T04:30:00Z")
        self.assertIsNone(out["end_time"])


if __name__ == "__main__":
    unittest.main()
