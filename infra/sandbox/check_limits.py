#!/usr/bin/env python3
"""Checks the limits on logins, sign-ups and join codes against the running sandbox: sandbox.sh up, then run this."""
import json
import subprocess
import time
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

API = "http://localhost:3131/api/users"
PARENT, ADMIN = "demo_parent@campuscircle.com", "demo_admin@campuscircle.com"
failed = 0


def sql(query):
    return subprocess.run(["docker", "exec", "campus-sandbox-db", "psql", "-qXAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-c", query],
                          check=True, capture_output=True, text=True).stdout.strip()


def call(path, body=None, headers=None):
    data = json.dumps(body).encode() if body else None
    request = urllib.request.Request(API + path, data=data, headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(request) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def login(email, password, **headers):
    return call("/login", {"email": email, "password": password}, headers)


def check(name, got, want):
    global failed
    failed += got != want
    print("ok  " if got == want else "FAIL", name, "" if got == want else f"-> {got}, expected {want}")


def clear():
    sql("DELETE FROM public.attempts")


clear()
check("four mistakes, then the right password", [login(PARENT, "wrong")[0] for _ in range(4)] + [login(PARENT, "password123")[0]], [401] * 4 + [200])
check("the right password clears that person's mistakes", sql("SELECT count(*) FROM public.attempts WHERE key LIKE 'person:%'"), "0")
check("the sixth wrong try is refused", [login(PARENT, "wrong")[0] for _ in range(6)], [401] * 5 + [429])
status, answer = login(PARENT, "password123")
check("even with the right password", status, 429)
print("     message:", answer["detail"])
check("capitals in the email don't help", login(PARENT.upper(), "wrong")[0], 429)
check("nor does a made-up address", login(PARENT, "wrong", **{"X-Forwarded-For": "203.0.113.7"})[0], 429)
guest = {"email": PARENT, "password": "wrong-password", "full_name": "Some One", "phone": "555-0100"}
check("nor does signing up with that email", call("/register/guest", guest)[0], 429)
check("other people can still log in", login(ADMIN, "password123")[0], 200)
sql("UPDATE public.attempts SET at = at - interval '16 minutes'")
check("15 minutes later it works again", login(PARENT, "password123")[0], 200)

clear()
with ThreadPoolExecutor(40) as pool:
    results = Counter(pool.map(lambda _: login(PARENT, "wrong")[0], range(40)))
check("40 guesses at the same moment", dict(results), {401: 5, 429: 35})

clear()
check("wrong passwords on the sign-up form count", [call("/register/guest", guest)[0] for _ in range(6)], [400] * 5 + [429])

clear()
with ThreadPoolExecutor(10) as pool:
    results = Counter(pool.map(lambda n: login(f"nobody{n}@example.com", "wrong")[0], range(60)))
check("one address trying 60 emails", dict(results), {401: 50, 429: 10})

clear()
with ThreadPoolExecutor(10) as pool:
    results = Counter(pool.map(lambda n: call(f"/register/school?code=ABCD{n:04}")[0], range(60)))
check("guessing 60 join codes", dict(results), {404: 50, 429: 10})

clear()
stamp = int(time.time())
new = [{**guest, "email": f"guest{stamp}-{n}@example.com", "password": "a-good-password"} for n in range(32)]
check("32 guest accounts from one address", dict(Counter(call("/register/guest", g)[0] for g in new)), {201: 30, 429: 2})
check("no emails or addresses are stored", sql("SELECT count(*) FROM public.attempts WHERE key LIKE '%@%' OR key ~ '[0-9]+[.][0-9]+[.]'"), "0")
check("closed to Supabase's web API", sql("SELECT has_function_privilege('anon', 'public.take_attempt(uuid,text[],int[],int[])', 'execute') "
                                          "OR has_table_privilege('anon', 'public.attempts', 'select')"), "f")
sql(f"DELETE FROM public.guests WHERE email LIKE 'guest{stamp}-%'; DELETE FROM auth.users WHERE email LIKE 'guest{stamp}-%'")
clear()
print("All good." if not failed else f"{failed} failed.")
raise SystemExit(bool(failed))
