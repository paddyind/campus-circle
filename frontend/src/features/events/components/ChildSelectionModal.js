import React, { useCallback, useEffect, useState } from 'react';
import { apiCall } from '../../../api/client';
import AddChildModal from '../../profile/components/AddChildModal';
import { ApprovalBadge, ErrorText, plainButton, primaryButton } from '../../joining/fields';
import { ageOf } from '../../joining/dates';

/** Pick a child to register for an event. With `title` it is used to cancel instead. */
const ChildSelectionModal = ({ isOpen, onClose, onSelect, title }) => {
  const isCancelMode = Boolean(title);
  const [children, setChildren] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    apiCall('/users/me/children').then((c) => { setChildren(c); setError(''); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { if (isOpen) load(); }, [isOpen, load]);

  if (!isOpen) return null;
  if (adding) return <AddChildModal isOpen onClose={() => setAdding(false)} onSuccess={load} />;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label={title || 'Register a child'}>
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6 max-h-full overflow-y-auto">
        <h2 className="text-2xl font-bold text-gray-900 mb-4">{title || 'Register a child'}</h2>
        <ErrorText>{error}</ErrorText>
        {!children && !error && <p className="text-gray-600">Loading…</p>}
        {children?.length === 0 && <p className="text-gray-600">You have no children in your account yet.</p>}
        <div className="space-y-2">
          {(children || []).map((c) => {
            const approved = isCancelMode || c.approval_status === 'approved';
            return (
              <button key={c.id} type="button" disabled={!approved} onClick={() => onSelect(c.id)}
                className="w-full text-left p-4 border border-gray-300 rounded-lg flex justify-between items-center gap-3 enabled:hover:bg-indigo-50 enabled:hover:border-indigo-500 disabled:bg-gray-50">
                <span>
                  <span className="block font-semibold text-gray-900">{c.full_name}</span>
                  {c.dob && <span className="text-sm text-gray-600">{ageOf(c.dob)} years{c.class_name && `, ${c.class_name}`}</span>}
                </span>
                {!approved && <ApprovalBadge status={c.approval_status} />}
              </button>
            );
          })}
        </div>
        {!isCancelMode && children?.some((c) => c.approval_status !== 'approved') && (
          <p className="text-sm text-gray-600 mt-3">You can register a child once the school has approved them.</p>
        )}
        <div className="flex flex-wrap gap-3 mt-6">
          <button type="button" onClick={onClose} className={plainButton}>Close</button>
          {!isCancelMode && <button type="button" onClick={() => setAdding(true)} className={primaryButton}>Add a child under 14</button>}
        </div>
      </div>
    </div>
  );
};

export default ChildSelectionModal;
