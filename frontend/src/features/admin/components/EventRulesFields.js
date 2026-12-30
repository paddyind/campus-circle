import React, { useEffect, useState } from 'react';
import { apiCall } from '../../../api/client';
import { Field } from '../../joining/fields';

export const RULE_DEFAULTS = {
  audience: 'school', needs_approval: false, application_deadline: '', min_age: '', max_age: '', min_grade: '', max_grade: '',
  max_per_school: '', invited_tenants: null, public_notice: '',
};
const NUMBERS = ['min_age', 'max_age', 'min_grade', 'max_grade', 'max_per_school'];

export const rulesFromEvent = (event, toLocalInput) => ({
  ...RULE_DEFAULTS,
  ...Object.fromEntries(Object.keys(RULE_DEFAULTS).filter((k) => event[k] != null).map((k) => [k, event[k]])),
  application_deadline: toLocalInput(event.application_deadline),
});

/** Throws when the form can't mean what it says. */
export const rulesPayload = (form) => {
  if (form.audience === 'open' && form.invited_tenants?.length === 0) throw new Error('Please choose at least one school, or untick "Only schools I choose".');
  return {
    audience: form.audience,
    needs_approval: form.needs_approval,
    application_deadline: form.application_deadline ? new Date(form.application_deadline).toISOString() : null,
    ...Object.fromEntries(NUMBERS.map((k) => [k, form[k] === '' ? null : Number(form[k])])),
    invited_tenants: form.invited_tenants?.length ? form.invited_tenants : null,
    public_notice: form.public_notice.trim() || null,
  };
};

/** Who can take part in an event. `onChange(field, value)`. */
const EventRulesFields = ({ form, onChange }) => {
  const [schools, setSchools] = useState([]);
  const open = form.audience === 'open';
  useEffect(() => { if (open) apiCall('/applications/schools').then(setSchools).catch(() => {}); }, [open]);
  const number = (name, label, min, max) => (
    <Field label={label} type="number" min={min} max={max} value={form[name]} onChange={(e) => onChange(name, e.target.value)} />
  );
  const invited = form.invited_tenants;

  return (
    <fieldset className="border border-gray-200 rounded-lg p-4 space-y-4">
      <legend className="px-1 font-semibold text-gray-800">Who can take part</legend>
      <Field as="select" label="Open to" value={form.audience} onChange={(e) => onChange('audience', e.target.value)}>
        <option value="school">Only our school</option>
        <option value="open">Our school and other schools</option>
      </Field>
      {open && (
        <>
          <p className="p-3 bg-yellow-50 border border-yellow-200 rounded-md text-sm text-yellow-900">
            Anyone can read the title, time, place, these rules and the text below. The description, files and participants stay private.
            You approve every person from another school.
          </p>
          <Field as="textarea" rows={2} maxLength={500} label="Public text (optional)" value={form.public_notice} onChange={(e) => onChange('public_notice', e.target.value)} />
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        {number('min_age', 'Age from', 2, 100)}
        {number('max_age', 'Age up to', 2, 100)}
        {number('min_grade', 'Grade from', 1, 12)}
        {number('max_grade', 'Grade up to', 1, 12)}
      </div>
      <Field label="Register or apply by" type="datetime-local" value={form.application_deadline} onChange={(e) => onChange('application_deadline', e.target.value)} hint="Empty: until the event starts." />
      {open && (
        <>
          {number('max_per_school', 'Most places for each other school', 1)}
          <div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={invited !== null} onChange={(e) => onChange('invited_tenants', e.target.checked ? [] : null)} />
              Only schools I choose
            </label>
            {invited !== null && (
              <div className="mt-2 ml-6 space-y-1">
                {schools.map((s) => (
                  <label key={s.slug} className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" checked={invited.includes(s.slug)}
                      onChange={(e) => onChange('invited_tenants', e.target.checked ? [...invited, s.slug] : invited.filter((x) => x !== s.slug))} />
                    {s.name}
                  </label>
                ))}
                <p className="text-xs text-gray-500">Only schools that use CampusCircle can be chosen.</p>
              </div>
            )}
          </div>
        </>
      )}
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={form.needs_approval} onChange={(e) => onChange('needs_approval', e.target.checked)} />
        Also approve each registration from our own school
      </label>
    </fieldset>
  );
};

export default EventRulesFields;
