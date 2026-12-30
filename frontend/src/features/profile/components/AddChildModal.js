import React, { useEffect, useState } from 'react';
import { apiCall } from '../../../api/client';
import { ErrorText, Field, GradeFields, plainButton, primaryButton } from '../../joining/fields';
import { ageOf, today } from '../../joining/dates';

const EMPTY = { full_name: '', dob: '', school_id: '', class_id: '' };

/** Add a child under 14, or change one when `child` is given. The school approves both. */
const AddChildModal = ({ isOpen, onClose, onSuccess, child }) => {
  const [form, setForm] = useState(EMPTY);
  const [schools, setSchools] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setForm(child ? { full_name: child.full_name, dob: child.dob || '', school_id: child.school_id || '', class_id: child.class_id || '' } : EMPTY);
    apiCall('/users/me/schools')
      .then((list) => {
        setSchools(list);
        if (list.length === 1) setForm((f) => ({ ...f, school_id: f.school_id || list[0].id }));
      })
      .catch((e) => setError(e.message));
  }, [isOpen, child]);

  if (!isOpen) return null;
  const tooOld = ageOf(form.dob) >= 14;

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = { ...form, class_id: form.class_id || null };
      const saved = child
        ? await apiCall(`/users/me/children/${child.id}`, { method: 'PUT', body })
        : await apiCall('/users/me/children', { method: 'POST', body });
      onSuccess?.(saved);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label="Child">
      <form onSubmit={save} className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 space-y-4 max-h-full overflow-y-auto">
        <h2 className="text-2xl font-bold text-gray-900">{child ? 'Change details' : 'Add a child under 14'}</h2>
        <p className="text-sm text-gray-600">
          {child?.approval_status === 'approved'
            ? 'If you change something, the school checks it again before your child can register for new events.'
            : 'The school checks the details. After that you can register your child for events.'}
        </p>
        <Field label="Full name" required minLength={2} value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} />
        <Field label="Date of birth" type="date" required max={today()} value={form.dob} onChange={(e) => set({ dob: e.target.value })} />
        <GradeFields schools={schools} value={form} onChange={set} />
        <ErrorText>{tooOld ? 'From 14, students sign up themselves with the join code and give your email.' : error}</ErrorText>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className={`flex-1 ${plainButton}`}>Cancel</button>
          <button type="submit" disabled={saving || tooOld} className={`flex-1 ${primaryButton}`}>{saving ? 'Saving…' : child ? 'Save' : 'Add child'}</button>
        </div>
      </form>
    </div>
  );
};

export default AddChildModal;
