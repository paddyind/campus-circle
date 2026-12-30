import React, { useId } from 'react';

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500';

export const Field = ({ label, hint, as: Control = 'input', children, ...props }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <Control id={id} className={inputClass} {...props}>{children}</Control>
      {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
    </div>
  );
};

/** School and grade. `schools`: [{ id, name, classes: [{ id, name }] }] */
export const GradeFields = ({ schools, value, onChange }) => {
  const classes = schools.find((s) => s.id === value.school_id)?.classes || [];
  return (
    <>
      <Field as="select" label="School" required value={value.school_id || ''}
        onChange={(e) => onChange({ school_id: e.target.value, class_id: '' })}>
        <option value="">Choose</option>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Field>
      {classes.length > 0 && (
        <Field as="select" label="Grade" required value={value.class_id || ''} onChange={(e) => onChange({ class_id: e.target.value })}>
          <option value="">Choose</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Field>
      )}
    </>
  );
};

export const ErrorText = ({ children }) =>
  children ? <p role="alert" className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-md text-sm">{children}</p> : null;

export const primaryButton = 'bg-indigo-600 text-white px-4 py-2 rounded-lg font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed';
export const plainButton = 'bg-gray-200 text-gray-800 px-4 py-2 rounded-lg font-semibold hover:bg-gray-300 disabled:opacity-50';

const BADGES = {
  pending: ['Waiting for approval', 'bg-yellow-100 text-yellow-800'],
  more_info: ['School has a question', 'bg-orange-100 text-orange-800'],
  approved: ['Approved', 'bg-green-100 text-green-800'],
  declined: ['Declined', 'bg-red-100 text-red-800'],
};
export const ApprovalBadge = ({ status }) => {
  const [text, colors] = BADGES[status] || BADGES.pending;
  return <span className={`inline-block px-2 py-1 rounded text-xs font-semibold ${colors}`}>{text}</span>;
};
