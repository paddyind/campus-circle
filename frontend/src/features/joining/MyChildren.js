import React, { useCallback, useEffect, useState } from 'react';
import { apiCall } from '../../api/client';
import AddChildModal from '../profile/components/AddChildModal';
import { ApprovalBadge, ErrorText, primaryButton } from './fields';
import { formatDay } from './dates';

/** A parent's children with their approval, and adding or changing one. */
const MyChildren = () => {
  const [children, setChildren] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // a child, or 'new'

  const load = useCallback(() => {
    apiCall('/users/me/children').then((c) => { setChildren(c); setError(''); }).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  return (
    <section className="bg-white shadow-lg rounded-lg p-6 mb-6">
      <div className="flex flex-wrap gap-3 justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800">My children</h2>
        <button type="button" onClick={() => setEditing('new')} className={`text-sm ${primaryButton}`}>Add a child under 14</button>
      </div>
      <ErrorText>{error}</ErrorText>
      {children?.length === 0 && <p className="text-gray-600">No children yet.</p>}
      <ul className="space-y-3">
        {(children || []).map((c) => (
          <li key={c.id} className="border border-gray-200 rounded-lg p-4 flex justify-between gap-3">
            <div>
              <p className="font-semibold text-gray-900">{c.full_name}</p>
              <p className="text-sm text-gray-600 mb-2">{[formatDay(c.dob), c.school_name, c.class_name].filter(Boolean).join(' · ')}</p>
              <ApprovalBadge status={c.approval_status} />
              {c.approval_status !== 'approved' && c.approval_message && <p className="mt-2 text-sm text-gray-800">School: “{c.approval_message}”</p>}
            </div>
            {!c.has_login && (
              <button type="button" onClick={() => setEditing(c)} className="self-start text-indigo-600 hover:underline text-sm font-semibold">Change</button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500 mt-4">From 14, students sign up themselves with the join code and give your email.</p>
      <AddChildModal isOpen={editing !== null} child={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSuccess={load} />
    </section>
  );
};

export default MyChildren;
