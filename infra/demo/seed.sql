-- Made-up people and upcoming events for filming. Runs only in the throwaway demo database (stack.sh).
\set ON_ERROR_STOP on
DELETE FROM campus_circle.event_registrations;
DELETE FROM campus_circle.event_resources;
DELETE FROM campus_circle.events;
DELETE FROM campus_circle.students;
DELETE FROM campus_circle_auth.users;
DELETE FROM campus_bhis.events;
DELETE FROM campus_bhis.students;
DELETE FROM campus_bhis_auth.users;
DELETE FROM public.guests;

INSERT INTO campus_circle_auth.users (id, email) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'meera@example.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'priya@example.com');
INSERT INTO campus_circle.users (id, role, approval_status) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'parent', 'approved'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'admin', 'approved');
UPDATE public.tenants SET join_code = 'DEMQ2345' WHERE slug = 'demo-circle';
INSERT INTO campus_circle.parents (id, email, full_name, phone) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'meera@example.com', 'Meera Nair', '555-0142'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'priya@example.com', 'Priya Thomas', '555-0100');

INSERT INTO campus_circle.events (id, school_id, title, description, start_time, end_time, location, max_registrations)
SELECT ('bbbbbbbb-0000-4000-8000-00000000000' || n)::uuid, '550e8400-e29b-41d4-a716-446655440000', title, about,
       date_trunc('day', now()) + days * interval '1 day' + from_h * interval '1 hour',
       date_trunc('day', now()) + days * interval '1 day' + to_h * interval '1 hour', place, seats
FROM (VALUES
  (1, 'Annual Science Fair', 'Students show the projects they built this term. Families are welcome.', 6, 4, 8, 'Main Auditorium', 100),
  (2, 'Sports Day', 'Races, relays and team games between the four houses.', 12, 3, 9, 'Sports Ground', 200),
  (3, 'Math Olympiad', 'A friendly maths contest for Grades 4 to 8.', 18, 4, 7, 'Examination Hall', 50),
  (4, 'Cultural Festival', 'An evening of music, dance and art by our students.', 25, 10, 14, 'Cultural Center', 150)
) AS e(n, title, about, days, from_h, to_h, place, seats);

INSERT INTO campus_circle.event_resources (event_id, category, visibility, storage_path, filename) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000001', 'details', 'public', 'demo', 'Project guidelines.pdf');

INSERT INTO campus_circle.students (id, school_id, class_id, full_name, dob, approval_status)
SELECT gen_random_uuid(), '550e8400-e29b-41d4-a716-446655440000', '770e8400-e29b-41d4-a716-446655440003', name, DATE '2016-04-10', 'approved'
FROM unnest(ARRAY['Anaya Rao', 'Dev Mehta', 'Ishaan Pillai', 'Kavya Menon', 'Leo Fernandes', 'Nisha Shah', 'Omar Khan', 'Tara Bose']) AS name;
INSERT INTO campus_circle.event_registrations (event_id, student_id, registered_at)
SELECT e.id, s.id, now() - row_number() OVER () * interval '3 hours'
FROM campus_circle.events e, campus_circle.students s
WHERE e.title IN ('Annual Science Fair', 'Sports Day') OR s.full_name < 'Kavya';

-- Meera's son, already approved
INSERT INTO campus_circle.students (id, school_id, class_id, full_name, dob, approval_status) VALUES
  ('cccccccc-0000-4000-8000-000000000001', '550e8400-e29b-41d4-a716-446655440000', '770e8400-e29b-41d4-a716-446655440003', 'Aarav Nair', DATE '2017-06-14', 'approved');
INSERT INTO campus_circle.parent_students (parent_id, student_id) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001');

-- An event for other schools too
INSERT INTO campus_circle.events (id, school_id, title, description, start_time, end_time, location, max_registrations,
                                  audience, public_notice, application_deadline, min_age, max_age, min_grade, max_grade, max_per_school)
VALUES ('bbbbbbbb-0000-4000-8000-000000000005', '550e8400-e29b-41d4-a716-446655440000', 'Inter-School Quiz',
        'Three rounds: science, history and sports. Report at the front desk at 9:30.',
        date_trunc('day', now()) + interval '30 days 4 hours', date_trunc('day', now()) + interval '30 days 8 hours', 'Main Auditorium', 40,
        'open', 'A friendly quiz for young readers. Bring your school ID.', date_trunc('day', now()) + interval '20 days 12 hours', 8, 13, 3, 8, 2);

-- The second school: a parent with two children, and a student of 15 whose parent is Kiran too
INSERT INTO campus_bhis_auth.users (id, email) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000003', 'kiran@example.com'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'zoya@example.com');
INSERT INTO campus_bhis.users (id, role, approval_status) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000003', 'parent', 'approved'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'student', 'approved');
INSERT INTO campus_bhis.parents (id, email, full_name, phone) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000003', 'kiran@example.com', 'Kiran Shah', '555-0163');
INSERT INTO campus_bhis.students (id, auth_user_id, school_id, class_id, full_name, dob, approval_status) VALUES
  ('cccccccc-0000-4000-8000-000000000002', NULL, 'a11e8400-e29b-41d4-a716-446655440000', 'b22e8400-e29b-41d4-a716-446655440005', 'Rohan Shah', (now() - interval '10 years 6 months')::date, 'approved'),
  ('cccccccc-0000-4000-8000-000000000003', NULL, 'a11e8400-e29b-41d4-a716-446655440000', 'b22e8400-e29b-41d4-a716-446655440001', 'Lila Shah', (now() - interval '6 years 6 months')::date, 'approved'),
  ('cccccccc-0000-4000-8000-000000000004', NULL, 'a11e8400-e29b-41d4-a716-446655440000', 'b22e8400-e29b-41d4-a716-446655440004', 'Nia Shah', (now() - interval '9 years 6 months')::date, 'pending'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000004', 'a11e8400-e29b-41d4-a716-446655440000', 'b22e8400-e29b-41d4-a716-446655440005', 'Zoya Shah', (now() - interval '15 years 6 months')::date, 'approved');
INSERT INTO campus_bhis.parent_students (parent_id, student_id)
SELECT 'aaaaaaaa-0000-4000-8000-000000000003', id FROM campus_bhis.students;
