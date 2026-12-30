import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { apiCall } from '../../../api/client';
import { ErrorText, Field, plainButton, primaryButton } from '../../joining/fields';
import { formatDay } from '../../joining/dates';

const TABS = [['pending', 'Waiting'], ['more_info', 'Asked for more'], ['approved', 'Approved'], ['declined', 'Declined']];
const ROLES = { parent: 'Parent', student: 'Student', child: 'Child' };
const ACTIONS = { approved: 'Approved', declined: 'Declined', more_info: 'Asked', reply: 'Answer' };
const CHECKS = {
  age_proof: 'Age proof seen',
  school_id: 'School ID seen',
  grade_confirmed: 'Grade confirmed with the school',
  known_in_person: 'Known to the school in person',
};

const ApprovalsPage = () => {
  const slug = useSelector((state) => state.auth.currentTenant?.slug);
  const [tab, setTab] = useState('pending');
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setPeople(await apiCall(`/approvals/?status=${tab}`));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [tab]);

  useEffect(() => { setPeople(null); load(); }, [load, slug]);

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-gray-900">Approvals</h1>
      <p className="text-gray-600 mt-1 mb-6">Only people you approve can see the school's events and register.</p>
      <JoinCode key={slug} />
      <div className="flex flex-wrap gap-2 mb-6" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${tab === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'}`}>
            {label}
          </button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {!people && !error && <p className="text-gray-600">Loading…</p>}
      {people?.length === 0 && <p className="bg-white shadow rounded-lg p-8 text-center text-gray-600">Nobody here.</p>}
      <div className="space-y-4">
        {(people || []).map((p) => <Person key={`${p.kind}-${p.id}`} person={p} onDone={load} />)}
      </div>
    </div>
  );
};

const JoinCode = () => {
  const [code, setCode] = useState(undefined);
  const [error, setError] = useState('');
  const run = async (method, question) => {
    if (question && !window.confirm(question)) return;
    try {
      setCode((await apiCall('/approvals/join-code', { method })).code);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { run('GET'); }, []);

  return (
    <section className="bg-white shadow-lg rounded-lg p-6 mb-6">
      <h2 className="text-lg font-semibold text-gray-800">Join code</h2>
      <ErrorText>{error}</ErrorText>
      {code && (
        <>
          <p className="text-3xl font-mono font-bold tracking-widest text-indigo-700 my-2">{code.slice(0, 4)}-{code.slice(4)}</p>
          <p className="text-sm text-gray-600 mb-4">Give it to parents and students of your school. They need it to sign up, and then wait here for your approval.</p>
          <div className="flex flex-wrap gap-3 text-sm">
            <button type="button" className={plainButton} onClick={() => run('POST', 'Make a new code? The current one stops working.')}>New code</button>
            <button type="button" className={plainButton} onClick={() => run('DELETE', 'Close sign-up? Nobody can sign up until you make a new code.')}>Close sign-up</button>
          </div>
        </>
      )}
      {code === null && (
        <>
          <p className="text-gray-600 my-2">Sign-up is closed. Make a code to let people sign up.</p>
          <button type="button" className={primaryButton} onClick={() => run('POST')}>Make a join code</button>
        </>
      )}
    </section>
  );
};

const Fact = ({ label, children, missing }) => (
  <div>
    <dt className="text-xs uppercase tracking-wide text-gray-500">{label}</dt>
    <dd className={children ? 'text-gray-900 break-words' : 'text-red-700'}>{children || missing || 'Missing'}</dd>
  </div>
);

const parentAnswer = (p) => {
  if (p.age === null || p.age >= 18) return 'Not needed';
  if (p.parent_consent === 'given') return `Yes, ${p.parent_name || p.parent_email}, ${new Date(p.parent_consent_at).toLocaleDateString()}`;
  return p.parent_consent === 'refused' ? 'Said no' : `Waiting for ${p.parent_email}`;
};

const Person = ({ person: p, onDone }) => {
  const [checks, setChecks] = useState([]);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(p.approval_status !== 'approved'); // decided people: form on request

  const decide = async (decision) => {
    if (decision === 'more_info' && !message.trim()) return setError('Please write your question in "Message to the person".');
    if (decision === 'declined' && !window.confirm(`${p.approval_status === 'approved' ? 'Remove the approval of' : 'Decline'} ${p.full_name}?`)) return undefined;
    setBusy(true);
    setError('');
    try {
      await apiCall(`/approvals/${p.kind}/${p.id}`, { method: 'POST', body: { decision, checks, note: note || null, message: message || null } });
      return onDone();
    } catch (e) {
      setBusy(false);
      return setError(e.message);
    }
  };

  return (
    <article className="bg-white shadow-lg rounded-lg p-6">
      <div className="flex flex-wrap items-baseline gap-x-3 mb-4">
        <h2 className="text-xl font-semibold text-gray-900">{p.full_name}</h2>
        <span className="text-sm font-semibold text-indigo-700">{ROLES[p.role]}</span>
        <span className="text-sm text-gray-500">{' '}since {new Date(p.created_at).toLocaleDateString()}</span>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        {p.role === 'parent' ? (
          <>
            <Fact label="Email">{p.email}</Fact>
            <Fact label="Phone">{p.phone}</Fact>
            <Fact label="Children" missing="None added yet">{p.children}</Fact>
          </>
        ) : (
          <>
            <Fact label="Age">{p.dob && `${p.age} (born ${formatDay(p.dob)})`}</Fact>
            <Fact label="School and grade">{[p.school_name, p.class_name].filter(Boolean).join(', ')}</Fact>
            {p.role === 'student' && <Fact label="Email">{p.email}</Fact>}
            {p.role === 'student'
              ? <Fact label="Parent's approval">{parentAnswer(p)}</Fact>
              : <Fact label="Added by parent">{p.parent_name && `${p.parent_name}, ${p.parent_email}`}</Fact>}
          </>
        )}
      </dl>

      {p.history.length > 0 && (
        <ul className="mb-4 text-sm text-gray-700 space-y-1 border-l-2 border-gray-200 pl-3">
          {p.history.map((h) => (
            <li key={h.created_at}>
              <strong>{ACTIONS[h.action]}</strong> {new Date(h.created_at).toLocaleString()}{h.actor_name && ` by ${h.actor_name}`}
              {h.checks.length > 0 && ` · ${h.checks.map((c) => CHECKS[c]).join(', ')}`}
              {h.message && ` · “${h.message}”`}
              {h.note && ` · Note: ${h.note}`}
            </li>
          ))}
        </ul>
      )}

      {!open ? <button type="button" onClick={() => setOpen(true)} className="text-indigo-600 hover:underline text-sm font-semibold">Change decision</button> : (
        <>
          <fieldset className="mb-4">
            <legend className="text-sm font-medium text-gray-700 mb-2">Checked outside the app (don't upload copies of documents)</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.entries(CHECKS).filter(([id]) => p.role !== 'parent' || !['age_proof', 'grade_confirmed'].includes(id)).map(([id, label]) => (
                <label key={id} className="flex items-center gap-2 text-gray-800">
                  <input type="checkbox" className="h-4 w-4" checked={checks.includes(id)}
                    onChange={(e) => setChecks(e.target.checked ? [...checks, id] : checks.filter((c) => c !== id))} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <Field as="textarea" rows={2} maxLength={1000} label="Note (only admins see it)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Field as="textarea" rows={2} maxLength={1000} label="Message to the person" value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>

          {p.approval_status !== 'approved' && p.blockers.length > 0 && (
            <p className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md text-sm text-yellow-900">Can't be approved yet: {p.blockers.join(' ')}</p>
          )}
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap gap-3 mt-4">
            {p.approval_status !== 'approved' && (
              <button type="button" disabled={busy || p.blockers.length > 0} onClick={() => decide('approved')} className={primaryButton}>Approve</button>
            )}
            <button type="button" disabled={busy} onClick={() => decide('more_info')} className={plainButton}>Ask for more</button>
            {p.approval_status !== 'declined' && (
              <button type="button" disabled={busy} onClick={() => decide('declined')} className="px-4 py-2 rounded-lg font-semibold bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-50">
                {p.approval_status === 'approved' ? 'Remove approval' : 'Decline'}
              </button>
            )}
          </div>
        </>
      )}
    </article>
  );
};

export default ApprovalsPage;
