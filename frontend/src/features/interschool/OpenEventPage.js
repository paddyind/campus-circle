import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiCall } from '../../api/client';
import { ErrorText, Field, primaryButton } from '../joining/fields';
import { ageOf, today } from '../joining/dates';
import { Notice } from './OpenEventsPage';

/** One open event: the public notice, and the form to apply. */
const OpenEventPage = () => {
  const { school, id } = useParams();
  const { token } = useSelector((state) => state.auth);
  const path = `/open-events/${school}/${id}`;
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { apiCall(path).then(setEvent).catch((e) => setError(e.message)); }, [path]);

  return (
    <div className="max-w-2xl w-full mx-auto px-4 py-12">
      <Link to="/open-events" className="text-indigo-600 hover:underline font-medium">← Open events</Link>
      <div className="mt-4"><ErrorText>{error}</ErrorText></div>
      {!event && !error && <p className="text-gray-600">Loading…</p>}
      {event && (
        <>
          <section className="bg-white shadow-lg rounded-lg p-6 my-4">
            <p className="text-sm font-semibold text-indigo-700">{event.school_name}</p>
            <h1 className="text-2xl font-bold text-gray-900 mb-3">{event.title}</h1>
            {event.public_notice && <p className="text-gray-700 mb-3 whitespace-pre-line">{event.public_notice}</p>}
            <Notice event={event} />
          </section>
          {event.closed ? <p className="bg-white shadow rounded-lg p-6 text-gray-600">{event.closed}</p>
            : token ? <Apply path={path} event={event} /> : <LoginFirst />}
        </>
      )}
    </div>
  );
};

const LoginFirst = () => {
  const next = useLocation().pathname;
  return (
    <section className="bg-white shadow-lg rounded-lg p-6">
      <h2 className="text-xl font-semibold text-gray-900 mb-3">Apply</h2>
      <p className="text-gray-700 mb-3"><strong>Your school uses CampusCircle?</strong> Log in with your account there.</p>
      <Link to="/login" state={{ next }} className={`inline-block ${primaryButton}`}>Log in</Link>
      <p className="text-gray-700 mt-6 mb-3"><strong>Your school doesn't use it, or you're not sure?</strong> Make a guest account. It only lets you apply for open events.</p>
      <Link to="/register/guest" state={{ next }} className="inline-block bg-white border-2 border-indigo-600 text-indigo-600 px-4 py-2 rounded-lg font-semibold hover:bg-indigo-50">Make a guest account</Link>
    </section>
  );
};

const Apply = ({ path, event }) => {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [chosen, setChosen] = useState('');
  const [form, setForm] = useState({ full_name: '', dob: '', grade: '', school_name: '', is_parent: false });
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const bind = (name) => ({ value: form[name], onChange: (e) => set({ [name]: e.target.value }) });

  useEffect(() => { apiCall(`${path}/me`).then(setMe).catch((e) => setError(e.message)); }, [path]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiCall(`${path}/apply`, {
        method: 'POST',
        body: me.kind === 'member' ? { student_id: chosen } : { ...form, grade: Number(form.grade) },
      });
      navigate('/my-applications', { state: { sent: true } });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const box = (text) => <p className="bg-white shadow rounded-lg p-6 text-gray-700">{text}</p>;
  if (!me) return error ? <ErrorText>{error}</ErrorText> : <p className="text-gray-600">Loading…</p>;
  if (me.kind === 'host') return box(<>This event is at your own school. <Link to={`/events/${event.id}`} className="text-indigo-600 underline">Open its event page</Link> to register.</>);
  if (me.kind === 'none') return box('Your school has to approve your account before you can apply.');
  if (me.problems.length) return box(me.problems.join(' '));
  if (me.kind === 'member' && me.people.length === 0) {
    return box(me.role === 'parent' ? 'You have no children in your account that your school has approved.' : 'Only parents and students can apply.');
  }
  const minor = me.kind === 'guest' && form.dob && ageOf(form.dob) < 18;

  return (
    <form onSubmit={submit} className="bg-white shadow-lg rounded-lg p-6 space-y-4">
      <h2 className="text-xl font-semibold text-gray-900">Apply</h2>
      {me.kind === 'member' ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-gray-700 mb-2">Who takes part?</legend>
          {me.people.map((p) => (
            <label key={p.id} className={`flex gap-3 p-4 border rounded-lg ${p.problems.length ? 'bg-gray-50 border-gray-200' : 'border-gray-300 cursor-pointer hover:border-indigo-500'}`}>
              <input type="radio" name="person" required className="h-4 w-4 mt-1" disabled={p.problems.length > 0} checked={chosen === p.id} onChange={() => setChosen(p.id)} />
              <span>
                <span className="block font-semibold text-gray-900">{p.full_name}</span>
                <span className="block text-sm text-gray-600">{[p.grade, p.school_name].filter(Boolean).join(', ')}</span>
                {p.problems.map((t) => <span key={t} className="block text-sm text-red-700">{t}</span>)}
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <>
          <p className="text-sm text-gray-600">Who takes part? For a child, a parent has to apply.</p>
          <Field label="Full name of the participant" required minLength={2} maxLength={100} {...bind('full_name')} />
          <Field label="Date of birth" type="date" required max={today()} {...bind('dob')} />
          <Field label="School" required minLength={2} maxLength={150} {...bind('school_name')} />
          <Field as="select" label="Grade" required {...bind('grade')}>
            <option value="">Choose</option>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>Grade {i + 1}</option>)}
          </Field>
          {minor && (
            <label className="flex items-start gap-2 text-gray-800">
              <input type="checkbox" required className="h-4 w-4 mt-1" checked={form.is_parent} onChange={(e) => set({ is_parent: e.target.checked })} />
              I am the parent or guardian of this child.
            </label>
          )}
        </>
      )}
      <label className="flex items-start gap-2 text-gray-800">
        <input type="checkbox" required className="h-4 w-4 mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          Send this to {event.school_name}: the participant's name, date of birth, grade and school, and my contact details
          ({[me.applicant.name, me.applicant.email, me.applicant.phone].filter(Boolean).join(', ')}).
        </span>
      </label>
      <ErrorText>{error}</ErrorText>
      <button type="submit" disabled={busy} className={primaryButton}>{busy ? 'Sending…' : 'Apply'}</button>
      <p className="text-sm text-gray-500">The organizer checks every application. They may ask to see a school ID or proof of age.</p>
    </form>
  );
};

export default OpenEventPage;
