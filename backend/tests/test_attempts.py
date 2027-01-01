"""What counts as a try, and whose address it is. Counting itself is tested on the sandbox: infra/sandbox/check_limits.py"""
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request

from app.core import attempts


def address(client, forwarded=(), proxies=0):
    headers = [(b"x-forwarded-for", f.encode()) for f in forwarded]
    with patch.object(attempts, "TRUSTED_PROXIES", proxies):
        return attempts.client_address(Request({"type": "http", "client": (client, 1), "headers": headers}))


class AddressTest(unittest.TestCase):
    def test_header_is_ignored_without_a_proxy(self):
        self.assertEqual(address("192.0.2.1", ["198.51.100.9"]), "192.0.2.1")

    def test_only_what_our_proxy_added_counts(self):
        self.assertEqual(address("10.0.0.2", ["1.1.1.1, 198.51.100.9"], proxies=1), "198.51.100.9")
        self.assertEqual(address("10.0.0.2", ["1.1.1.1", "198.51.100.9"], proxies=1), "198.51.100.9")
        self.assertEqual(address("10.0.0.2", [], proxies=1), "10.0.0.2")

    def test_ipv6_addresses_of_one_home_are_one(self):
        self.assertEqual(address("2001:db8:1:2:aaaa::1"), address("2001:db8:1:2:bbbb::2"))
        self.assertNotEqual(address("2001:db8:1:2::1"), address("2001:db8:1:3::1"))


class CountingTest(unittest.TestCase):
    def run_try(self, error=None, wait=0):
        """(what was raised, the arguments of the clean-up or None)"""
        with patch.object(attempts, "_take", return_value=wait), patch.object(attempts, "_forget") as forget:
            try:
                with attempts.password_try("Someone@Example.com ", "192.0.2.1"):
                    if error:
                        raise error
            except Exception as e:
                return e, forget.call_args
            return None, forget.call_args

    def test_wrong_password_stays_counted(self):
        self.assertIsNone(self.run_try(HTTPException(401))[1])

    def test_our_own_failures_do_not_count(self):
        for error in (HTTPException(503), HTTPException(429), ValueError()):
            self.assertIsNotNone(self.run_try(error)[1])

    def test_right_password_clears_earlier_mistakes(self):
        self.assertEqual(self.run_try()[1].args[1], attempts._key("person", "someone@example.com", "192.0.2.1"))

    def test_says_how_long_to_wait(self):
        error, _ = self.run_try(wait=61)
        self.assertEqual((error.status_code, error.headers["Retry-After"]), (429, "61"))
        self.assertIn("2 minutes", error.detail)


if __name__ == "__main__":
    unittest.main()
