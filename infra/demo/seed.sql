-- Made-up people and upcoming events for filming. Runs only in the throwaway demo database (stack.sh).
\set ON_ERROR_STOP on
DELETE FROM campus_circle.event_registrations;
DELETE FROM campus_circle.event_resources;
DELETE FROM campus_circle.events;
DELETE FROM campus_circle.students;
DELETE FROM campus_circle_auth.users;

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
