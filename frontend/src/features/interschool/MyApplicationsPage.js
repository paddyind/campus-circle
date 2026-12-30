import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { apiCall, downloadFile } from '../../api/client';
import { ApprovalBadge, ErrorText, Field, plainButton, primaryButton } from '../joining/fields';
import { formatWhen } from './rules';

/** Applications for events: at other schools, and at the own school where the organizer decides. */
const MyApplicationsPage = () => {
  const { token } = useSelector((state) => state.auth);
  const { pathname, state } = useLocation();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (token) apiCall('/open-events/mine').then((a) => { setItems(a); setError(''); }).catch((e) => setError(e.message));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (!token) return <Navigate to="/login" replace state={{ next: pathname }} />;
  return (
    <div className="max-w-3xl w-full mx-auto px-4 py-12">
      <div className="flex flex-wrap justify-between items-baseline gap-3 mb-6">
        <h1 className="text-3xl font-bold text-gray-900">My applications</h1>
        <Link to="/open-events" className="text-indigo-600 hover:underline font-semibold">Open events</Link>
      </div>
      {state?.sent && items?.some((a) => a.status === 'pending') && <p role="status" className="mb-4 p-3 bg-green-50 border border-green-200 text-green-900 rounded-md">Sent. The organizer checks it, and you see the answer here.</p>}
      <ErrorText>{error}</ErrorText>
      {!items && !error && <p className="text-gray-600">Loading…</p>}
      {items?.length === 0 && <p className="bg-white shadow rounded-lg p-8 text-center text-gray-600">You haven't applied for anything yet.</p>}
      <div className="space-y-4">{(items || []).map((a) => <Application key={a.id} item={a} onChange={load} />)}</div>
    </div>
  );
};

const Application = ({ item: a, onChange }) => {
  const path = `/open-events/mine/${a.school}/${a.id}`;
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const run = async (endpoint, options) => {
    setError('');
    try {
      await apiCall(endpoint, options);
      onChange();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <article className="bg-white shadow-lg rounded-lg p-6">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-xl font-semibold text-gray-900">{a.title}</h2>
        <ApprovalBadge status={a.status} />
      </div>
      <p className="text-sm font-semibold text-indigo-700">{a.host_name}</p>
      <p className="text-gray-700 mt-2">{a.full_name}{a.grade && `, ${a.grade}`}</p>
      <p className="text-gray-600">{formatWhen(a.start_time, a.end_time)}{a.location && ` · ${a.location}`}</p>
      {a.status !== 'pending' && a.message && <p className="mt-3 p-3 bg-gray-50 border border-gray-200 rounded-md text-gray-900">“{a.message}”</p>}
      {a.description && <p className="mt-3 text-gray-700 whitespace-pre-line">{a.description}</p>}
      {a.status === 'approved' && a.is_guest && <Files path={path} />}
      {a.status === 'approved' && !a.is_guest && <Link to={`/events/${a.event_id}`} className="inline-block mt-3 text-indigo-600 hover:underline">Event page and files</Link>}
      {a.status === 'more_info' && (
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); run(`${path}/reply`, { method: 'POST', body: { reply } }); }}>
          <Field as="textarea" label="Your answer" required rows={3} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} />
          <button type="submit" className={primaryButton}>Send</button>
        </form>
      )}
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
      {a.status !== 'declined' && (a.can_withdraw || a.status !== 'approved') && (
        <button type="button" className={`mt-3 text-sm ${plainButton}`}
          onClick={() => window.confirm(`Withdraw ${a.full_name} from ${a.title}?`) && run(path, { method: 'DELETE' })}>
          Withdraw
        </button>
      )}
    </article>
  );
};

const Files = ({ path }) => {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { apiCall(`${path}/files`).then(setFiles).catch(() => {}); }, [path]);
  return (
    <>
      {files.map((f) => (
        <button key={f.id} type="button" className="block mt-3 text-indigo-600 hover:underline"
          onClick={() => downloadFile(`${path}/files/${f.id}`, f.filename).catch((e) => setError(e.message))}>
          Download {f.filename}
        </button>
      ))}
      <ErrorText>{error}</ErrorText>
    </>
  );
};

export default MyApplicationsPage;
