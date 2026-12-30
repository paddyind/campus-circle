import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useLocation } from 'react-router-dom';
import { apiCall } from '../../../api/client';
import { ErrorText, plainButton, primaryButton } from '../../joining/fields';
import { formatDay } from '../../joining/dates';
import DecisionForm, { Fact } from './DecisionForm';

const TABS = [['pending', 'Waiting'], ['more_info', 'Asked for more'], ['approved', 'Approved'], ['declined', 'Declined']];
const ROLES = { parent: 'Parent', student: 'Student', child: 'Child' };
const ApprovalsPage = () => {
  const slug = useSelector((state) => state.auth.currentTenant?.slug);
  const { pathname } = useLocation();
  const forEvents = pathname === '/admin/applications'; // otherwise: people joining the school
  const [tab, setTab] = useState('pending');
  const [waiting, setWaiting] = useState({});
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setPeople(await apiCall(`${forEvents ? '/applications' : '/approvals'}/?status=${tab}`));
      setError('');
      const [joining, events] = await Promise.all([apiCall('/approvals/count'), apiCall('/applications/count')]);
      setWaiting({ joining: joining.waiting, events: events.waiting });
    } catch (e) {
      setError(e.message);
    }
  }, [tab, forEvents]);

  useEffect(() => { setPeople(null); load(); }, [load, slug]);

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-gray-900">Approvals</h1>
      <nav className="flex gap-6 border-b border-gray-300 mt-4 mb-6">
        {[['/admin/approvals', 'Joining the school', waiting.joining], ['/admin/applications', 'Taking part in events', waiting.events]].map(([to, label, n]) => (
          <Link key={to} to={to} aria-current={pathname === to ? 'page' : undefined}
            className={`pb-2 font-semibold ${pathname === to ? 'border-b-2 border-indigo-600 text-indigo-700' : 'text-gray-600 hover:text-gray-900'}`}>
            {label}{n > 0 && ` (${n})`}
          </Link>
        ))}
      </nav>
      <p className="text-gray-600 mb-6">
        {forEvents ? 'People from other schools, and your own members for events where you approve each registration.' : "Only people you approve can see the school's events and register."}
      </p>
      {!forEvents && <JoinCode key={slug} />}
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
        {(people || []).map((p) => (p.event_title
          ? <Application key={p.id} item={p} onDone={load} />
          : <Person key={`${p.kind}-${p.id}`} person={p} onDone={load} />))}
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

const parentAnswer = (p) => {
  if (p.age === null || p.age >= 18) return 'Not needed';
  if (p.parent_consent === 'given') return `Yes, ${p.parent_name || p.parent_email}, ${new Date(p.parent_consent_at).toLocaleDateString()}`;
  return p.parent_consent === 'refused' ? 'Said no' : `Waiting for ${p.parent_email}`;
};

const Person = ({ person: p, onDone }) => (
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

      <DecisionForm name={p.full_name} status={p.approval_status} history={p.history} blockers={p.blockers} onDone={onDone}
        checks={p.role === 'parent' ? ['school_id', 'known_in_person'] : undefined}
        send={(body) => apiCall(`/approvals/${p.kind}/${p.id}`, { method: 'POST', body })} />
    </article>
);

/** Someone who wants to take part in an event. */
const Application = ({ item: a, onDone }) => (
  <article className="bg-white shadow-lg rounded-lg p-6">
    <h2 className="text-xl font-semibold text-gray-900">{a.full_name}</h2>
    <p className="text-sm text-gray-600 mb-4">for <strong className="text-indigo-700">{a.event_title}</strong>, {new Date(a.event_start).toLocaleDateString()}</p>
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
      <Fact label="Age on the day">{a.dob && `${a.age} (born ${formatDay(a.dob)})`}</Fact>
      <Fact label="School and grade">{[a.school_name, a.grade].filter(Boolean).join(', ')}</Fact>
      <Fact label="Applied by">{[a.applicant_name, a.applicant_email, a.applicant_phone].filter(Boolean).join(', ')}</Fact>
      <Fact label="Checked before">
        {!a.is_guest ? 'Yes, member of our school' : a.home_school ? `Yes, ${a.home_school} approved this person` : <span className="text-red-700">No, guest account. Please check age and school.</span>}
      </Fact>
      <Fact label="Places">
        {`${a.places.taken}${a.places.total != null ? ` of ${a.places.total}` : ''} taken`}
        {a.is_guest && `, ${a.places.from_school}${a.places.per_school ? ` of ${a.places.per_school}` : ''} from this school`}
      </Fact>
    </dl>
    <DecisionForm name={a.full_name} status={a.status} history={a.history} blockers={a.blockers} onDone={onDone}
      send={(body) => apiCall(`/applications/${a.id}`, { method: 'POST', body })} />
  </article>
);

export default ApprovalsPage;
