import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { apiCall } from '../../api/client';
import { ErrorText } from '../joining/fields';
import { formatDeadline, formatWhen, whoCanApply } from './rules';

export const Notice = ({ event: e }) => (
  <dl className="space-y-1 text-gray-700">
    <div><dt className="inline font-semibold">When: </dt><dd className="inline">{formatWhen(e.start_time, e.end_time)}</dd></div>
    {e.location && <div><dt className="inline font-semibold">Where: </dt><dd className="inline">{e.location}</dd></div>}
    <div><dt className="inline font-semibold">Who can apply: </dt><dd className="inline">{whoCanApply(e).join(' · ') || 'Everyone'}</dd></div>
    {e.application_deadline && <div><dt className="inline font-semibold">Apply by: </dt><dd className="inline">{formatDeadline(e.application_deadline)}</dd></div>}
  </dl>
);

/** Events that schools opened to other schools. Anyone can read this page. */
const OpenEventsPage = () => {
  const { token } = useSelector((state) => state.auth);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { apiCall('/open-events').then(setEvents).catch((e) => setError(e.message)); }, []);

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-wrap justify-between items-baseline gap-3">
        <h1 className="text-3xl font-bold text-gray-900">Open events</h1>
        {token && <Link to="/my-applications" className="text-indigo-600 hover:underline font-semibold">My applications</Link>}
      </div>
      <p className="text-gray-600 mt-1 mb-6">Competitions and other events where children from other schools can take part.</p>
      <ErrorText>{error}</ErrorText>
      {!events && !error && <p className="text-gray-600">Loading…</p>}
      {events?.length === 0 && <p className="bg-white shadow rounded-lg p-8 text-center text-gray-600">No open events right now.</p>}
      <div className="space-y-4">
        {(events || []).map((e) => (
          <article key={e.id} className="bg-white shadow-lg rounded-lg p-6">
            <p className="text-sm font-semibold text-indigo-700">{e.school_name}</p>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">{e.title}</h2>
            <Notice event={e} />
            {e.closed
              ? <p className="mt-4 text-gray-500">{e.closed}</p>
              : <Link to={`/open-events/${e.school}/${e.id}`} className="inline-block mt-4 bg-indigo-600 text-white px-4 py-2 rounded-lg font-semibold hover:bg-indigo-700">Details and apply</Link>}
          </article>
        ))}
      </div>
    </div>
  );
};

export default OpenEventsPage;
