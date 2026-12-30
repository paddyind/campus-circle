import React, { useCallback, useEffect, useState } from 'react';
import { apiCall } from '../../api/client';
import { ErrorText, plainButton, primaryButton } from './fields';
import { formatDay } from './dates';

/** Students under 18 who named this parent: the parent says yes or no. Shows nothing when there are none. */
const ConsentRequests = ({ onAnswer }) => {
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { apiCall('/users/me/consents').then(setStudents).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);

  const answer = async (student, agree) => {
    if (!agree && !window.confirm(`Say no for ${student.full_name}? They will not be able to join.`)) return;
    setBusy(true);
    setError('');
    try {
      await apiCall(`/users/me/consents/${student.id}`, { method: 'POST', body: { agree } });
      load();
      onAnswer?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!students.length && !error) return null;
  return (
    <section className="bg-white shadow-lg rounded-lg p-6 mb-6 border-l-4 border-indigo-500">
      <h2 className="text-xl font-semibold text-gray-800 mb-2">Your approval is needed</h2>
      <ErrorText>{error}</ErrorText>
      <ul className="space-y-4">
        {students.map((s) => (
          <li key={s.id}>
            <p className="text-gray-800">
              <strong>{s.full_name}</strong> wants to join and named you as parent.
              <span className="block text-sm text-gray-600">{[formatDay(s.dob), s.school_name, s.class_name, s.email].filter(Boolean).join(' · ')}</span>
            </p>
            <p className="text-sm text-gray-600 my-2">
              If you approve, your child gets an own account, the school keeps these details, and your child can register for its events.
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={busy} onClick={() => answer(s, true)} className={primaryButton}>This is my child, I approve</button>
              <button type="button" disabled={busy} onClick={() => answer(s, false)} className={plainButton}>No</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default ConsentRequests;
