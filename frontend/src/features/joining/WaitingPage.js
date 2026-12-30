import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { apiCall } from '../../api/client';
import { bootstrapAuth } from '../auth/authSlice';
import ConsentRequests from './ConsentRequests';
import MyChildren from './MyChildren';
import { ErrorText, Field, GradeFields, plainButton, primaryButton } from './fields';
import { ageOf, today } from './dates';

const TEXT = {
  pending: ["Waiting for your school's approval", 'Your school checks who you are before you can see its events. This can take a few days.'],
  more_info: ['Your school has a question', 'Please answer below. Your school then looks at it again.'],
  declined: ["Your school didn't approve this account", 'If you think this is a mistake, please talk to your school.'],
};

/** What a person sees until the school approves them. */
const WaitingPage = () => {
  const dispatch = useDispatch();
  const [application, setApplication] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const a = await apiCall('/users/me/application');
      setError('');
      if (a.status === 'approved') dispatch(bootstrapAuth()); // opens the rest of the app
      else setApplication(a);
    } catch (e) {
      setError(e.message);
    }
  }, [dispatch]);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  if (!application) return <div className="max-w-2xl w-full mx-auto px-4 py-12">{error ? <ErrorText>{error}</ErrorText> : <p className="text-gray-600">Loading…</p>}</div>;
  const { status, role, message } = application;
  const [title, text] = TEXT[status];

  return (
    <div className="max-w-2xl w-full mx-auto px-4 py-12">
      <section className="bg-white shadow-lg rounded-lg p-6 mb-6">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{title}</h1>
        <p className="text-gray-600">{text}</p>
        {status !== 'pending' && message && <p className="mt-4 p-3 bg-gray-50 border border-gray-200 rounded-md text-gray-900">“{message}”</p>}
        <ErrorText>{error}</ErrorText>
        {status === 'pending' && <button type="button" onClick={load} className={`mt-4 text-sm ${plainButton}`}>Check again</button>}
        {status === 'more_info' && role === 'parent' && <Reply onSent={load} />}
      </section>
      {status !== 'declined' && role === 'parent' && <><ConsentRequests /><MyChildren /></>}
      {status !== 'declined' && role === 'student' && (
        <><ParentStep application={application} /><StudentDetails key={status} application={application} onSaved={load} /></>
      )}
    </div>
  );
};

const Reply = ({ onSent }) => {
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const send = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/users/me/application', { method: 'POST', body: { reply } });
      onSent();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form onSubmit={send} className="mt-4 space-y-3">
      <Field as="textarea" label="Your answer" required rows={3} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} />
      <ErrorText>{error}</ErrorText>
      <button type="submit" className={primaryButton}>Send</button>
    </form>
  );
};

const ParentStep = ({ application: a }) => {
  if (!a.needs_parent) return null;
  if (a.parent_consent === 'given') return <p className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg text-green-900">✓ Your parent approved.</p>;
  return (
    <section className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg text-yellow-900">
      {a.parent_consent === 'refused' ? (
        <p>Your parent said no. Talk to them, then save your details again to ask once more.</p>
      ) : (
        <>
          <p className="font-semibold">Your parent has to approve too</p>
          <p className="text-sm mt-1">
            Ask them to sign up as a parent with the same join code and the email <strong>{a.parent_email}</strong>, or to log in if they already have an account.
            They will see your name there.
          </p>
        </>
      )}
    </section>
  );
};

const StudentDetails = ({ application: a, onSaved }) => {
  const [schools, setSchools] = useState([]);
  const [form, setForm] = useState({
    full_name: a.full_name || '', dob: a.dob || '', school_id: a.school_id || '', class_id: a.class_id || '', parent_email: a.parent_email || '', reply: '',
  });
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const set = (changes) => { setSaved(false); setForm((f) => ({ ...f, ...changes })); };

  useEffect(() => { apiCall('/users/me/schools').then(setSchools).catch((e) => setError(e.message)); }, []);

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiCall('/users/me/application', {
        method: 'POST',
        body: { ...form, class_id: form.class_id || null, parent_email: form.parent_email || null, reply: form.reply || null },
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={save} className="bg-white shadow-lg rounded-lg p-6 space-y-4">
      <h2 className="text-xl font-semibold text-gray-800">My details</h2>
      {a.status === 'more_info' && (
        <Field as="textarea" label="Your answer" required rows={3} maxLength={1000} value={form.reply} onChange={(e) => set({ reply: e.target.value })} />
      )}
      <Field label="Full name" required minLength={2} value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} />
      <Field label="Date of birth" type="date" required max={today()} value={form.dob} onChange={(e) => set({ dob: e.target.value })} />
      <GradeFields schools={schools} value={form} onChange={set} />
      {ageOf(form.dob) < 18 && (
        <Field label="Your parent's email" type="email" required value={form.parent_email} onChange={(e) => set({ parent_email: e.target.value })} />
      )}
      <ErrorText>{error}</ErrorText>
      <button type="submit" className={primaryButton}>{a.status === 'more_info' ? 'Send' : 'Save'}</button>
      {saved && <span className="ml-3 text-green-700 text-sm">Saved</span>}
    </form>
  );
};

export default WaitingPage;
