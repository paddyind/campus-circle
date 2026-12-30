import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { apiCall } from '../../../api/client';
import { signUp, clearError } from '../authSlice';
import { ErrorText, Field, GradeFields, primaryButton } from '../../joining/fields';
import { ageOf, today } from '../../joining/dates';

const cleanCode = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

const SignUpPage = ({ role }) => {
  const isStudent = role === 'student';
  const dispatch = useDispatch();
  const location = useLocation();
  const { status, error, user } = useSelector((state) => state.auth);
  const [code, setCode] = useState(cleanCode(new URLSearchParams(location.search).get('code') || ''));
  const [school, setSchool] = useState(null); // { name, schools } once the code is right
  const [codeError, setCodeError] = useState('');
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', repeat: '', dob: '', school_id: '', class_id: '', parent_email: '' });
  const [formError, setFormError] = useState('');
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const bind = (name) => ({ name, value: form[name], onChange: (e) => set({ [name]: e.target.value }) });

  useEffect(() => { dispatch(clearError()); }, [dispatch, role]);

  useEffect(() => {
    setSchool(null);
    setCodeError('');
    if (code.length < 8) return undefined;
    let current = true;
    apiCall(`/users/register/school?code=${code}`)
      .then((data) => {
        if (!current) return;
        setSchool(data);
        set({ school_id: data.schools.length === 1 ? data.schools[0].id : '', class_id: '' });
      })
      .catch((e) => current && setCodeError(e.message));
    return () => { current = false; };
  }, [code]);

  if (user) return <Navigate to={user.role === 'student' ? '/dashboard/student' : '/dashboard/parent'} replace />;

  const age = ageOf(form.dob);
  const tooYoung = isStudent && age !== null && age < 14;
  const needsParent = isStudent && age !== null && age >= 14 && age < 18;

  const submit = (e) => {
    e.preventDefault();
    if (form.password !== form.repeat) return setFormError('The two passwords are not the same.');
    setFormError('');
    const { full_name, email, password, phone, dob, school_id, class_id, parent_email } = form;
    return dispatch(signUp({
      role, join_code: code, full_name: full_name.trim(), email: email.trim(), password,
      ...(isStudent
        ? { dob, school_id, class_id: class_id || null, parent_email: needsParent ? parent_email.trim() : null }
        : { phone: phone.trim() || null }),
    }));
  };

  return (
    <div className="w-full flex justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full">
        <h1 className="text-3xl font-extrabold text-gray-900 text-center">{isStudent ? 'Student sign-up' : 'Parent sign-up'}</h1>
        <p className="mt-2 text-center text-sm text-gray-600">
          {isStudent ? 'For students of 14 and older. ' : 'You can add your children under 14 afterwards. '}
          <Link to={`/register/${isStudent ? 'parent' : 'student'}`} className="font-medium text-indigo-600 hover:underline">
            {isStudent ? 'I am a parent' : 'I am a student'}
          </Link>
        </p>

        <form onSubmit={submit} className="mt-8 bg-white shadow-lg rounded-lg p-6 space-y-4">
          <Field label="Join code" required value={code} autoComplete="off" autoCapitalize="characters" placeholder="8 letters and numbers"
            onChange={(e) => setCode(cleanCode(e.target.value))} hint="You get this code from your school." />
          <ErrorText>{codeError}</ErrorText>

          {school && (
            <>
              <p className="p-3 bg-green-50 border border-green-200 text-green-900 rounded-md text-sm">You are joining <strong>{school.name}</strong>.</p>
              <Field label="Full name" required minLength={2} autoComplete="name" {...bind('full_name')} />
              {isStudent && <Field label="Date of birth" type="date" required max={today()} {...bind('dob')} />}
              {tooYoung ? (
                <p className="p-3 bg-yellow-50 border border-yellow-200 text-yellow-900 rounded-md text-sm">
                  Under 14, a parent signs up and adds you. Please ask your parent to use the{' '}
                  <Link to={`/register/parent?code=${code}`} className="underline font-medium">parent sign-up</Link>.
                </p>
              ) : (
                <>
                  {isStudent && <GradeFields schools={school.schools} value={form} onChange={set} />}
                  <Field label="Email" type="email" required autoComplete="email" {...bind('email')} />
                  {!isStudent && <Field label="Phone" type="tel" required autoComplete="tel" {...bind('phone')} hint="So the school can reach you to check your details." />}
                  {needsParent && (
                    <Field label="Your parent's email" type="email" required {...bind('parent_email')}
                      hint="Under 18, your parent has to approve. They need a parent account with this email." />
                  )}
                  <Field label="Password" type="password" required minLength={8} autoComplete="new-password" {...bind('password')} hint="At least 8 characters." />
                  <Field label="Repeat password" type="password" required autoComplete="new-password" {...bind('repeat')} />
                  <ErrorText>{formError || error}</ErrorText>
                  <button type="submit" disabled={status === 'loading'} className={`w-full ${primaryButton}`}>
                    {status === 'loading' ? 'Signing up…' : 'Sign up'}
                  </button>
                  <p className="text-xs text-gray-500">The school checks your details before you can see its events.</p>
                </>
              )}
            </>
          )}
        </form>
        <p className="mt-4 text-center text-sm text-gray-600">
          Already signed up? <Link to="/login" className="font-medium text-indigo-600 hover:underline">Log in</Link>
        </p>
      </div>
    </div>
  );
};

export default SignUpPage;
