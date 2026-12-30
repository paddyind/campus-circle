import React, { useState } from 'react';
import { ErrorText, Field, plainButton, primaryButton } from '../../joining/fields';

const ACTIONS = { approved: 'Approved', declined: 'Declined', more_info: 'Asked', reply: 'Answer' };
export const CHECKS = {
  age_proof: 'Age proof seen',
  school_id: 'School ID seen',
  grade_confirmed: 'Grade confirmed with the school',
  known_in_person: 'Known to the school in person',
};

export const Fact = ({ label, children, missing }) => (
  <div>
    <dt className="text-xs uppercase tracking-wide text-gray-500">{label}</dt>
    <dd className={children ? 'text-gray-900 break-words' : 'text-red-700'}>{children || missing || 'Missing'}</dd>
  </div>
);

/** What was decided so far, and the form to decide. `send(body)` posts the decision. */
const DecisionForm = ({ name, status, history, blockers, checks: offered = Object.keys(CHECKS), send, onDone }) => {
  const [checks, setChecks] = useState([]);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(status !== 'approved'); // decided people: form on request

  const decide = async (decision) => {
    if (decision === 'more_info' && !message.trim()) return setError('Please write your question in "Message to the person".');
    if (decision === 'declined' && !window.confirm(`${status === 'approved' ? 'Remove the approval of' : 'Decline'} ${name}?`)) return undefined;
    setBusy(true);
    setError('');
    try {
      await send({ decision, checks, note: note || null, message: message || null });
      return onDone();
    } catch (e) {
      setBusy(false);
      return setError(e.message);
    }
  };

  return (
    <>
      {history.length > 0 && (
        <ul className="mb-4 text-sm text-gray-700 space-y-1 border-l-2 border-gray-200 pl-3">
          {history.map((h) => (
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
              {offered.map((id) => (
                <label key={id} className="flex items-center gap-2 text-gray-800">
                  <input type="checkbox" className="h-4 w-4" checked={checks.includes(id)}
                    onChange={(e) => setChecks(e.target.checked ? [...checks, id] : checks.filter((c) => c !== id))} />
                  {CHECKS[id]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <Field as="textarea" rows={2} maxLength={1000} label="Note (only admins see it)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Field as="textarea" rows={2} maxLength={1000} label="Message to the person" value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>

          {status !== 'approved' && blockers.length > 0 && (
            <p className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md text-sm text-yellow-900">Can't be approved yet: {blockers.join(' ')}</p>
          )}
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap gap-3 mt-4">
            {status !== 'approved' && (
              <button type="button" disabled={busy || blockers.length > 0} onClick={() => decide('approved')} className={primaryButton}>Approve</button>
            )}
            <button type="button" disabled={busy} onClick={() => decide('more_info')} className={plainButton}>Ask for more</button>
            {status !== 'declined' && (
              <button type="button" disabled={busy} onClick={() => decide('declined')} className="px-4 py-2 rounded-lg font-semibold bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-50">
                {status === 'approved' ? 'Remove approval' : 'Decline'}
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
};

export default DecisionForm;
