import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { clearError, signUp } from '../auth/authSlice';
import { ErrorText, Field, primaryButton } from '../joining/fields';

const GuestSignUpPage = () => {
  const dispatch = useDispatch();
  const next = useLocation().state?.next || '/open-events';
  const { status, error, user } = useSelector((state) => state.auth);
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', repeat: '' });
  const [formError, setFormError] = useState('');
  const bind = (name) => ({ name, value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

  useEffect(() => { dispatch(clearError()); }, [dispatch]);
  if (user) return <Navigate to={next} replace />;

  const submit = (e) => {
    e.preventDefault();
    if (form.password !== form.repeat) return setFormError('The two passwords are not the same.');
    setFormError('');
    return dispatch(signUp({ role: 'guest', full_name: form.full_name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password }));
  };

  return (
    <div className="max-w-md w-full mx-auto py-12 px-4">
      <h1 className="text-3xl font-extrabold text-gray-900 text-center">Guest account</h1>
      <p className="mt-2 text-center text-sm text-gray-600">
        For events of schools that you don't belong to. For your own school, use the <Link to="/register/parent" className="text-indigo-600 hover:underline">sign-up with a join code</Link>.
      </p>
      <form onSubmit={submit} className="mt-8 bg-white shadow-lg rounded-lg p-6 space-y-4">
        <Field label="Your full name" required minLength={2} autoComplete="name" {...bind('full_name')} hint="For a child, a parent signs up and applies." />
        <Field label="Email" type="email" required autoComplete="email" {...bind('email')} />
        <Field label="Phone" type="tel" required minLength={5} autoComplete="tel" {...bind('phone')} hint="Only organizers of events you apply for see it." />
        <Field label="Password" type="password" required minLength={8} autoComplete="new-password" {...bind('password')} hint="At least 8 characters." />
        <Field label="Repeat password" type="password" required autoComplete="new-password" {...bind('repeat')} />
        <ErrorText>{formError || error}</ErrorText>
        <button type="submit" disabled={status === 'loading'} className={`w-full ${primaryButton}`}>{status === 'loading' ? 'Signing up…' : 'Sign up'}</button>
      </form>
      <p className="mt-4 text-center text-sm text-gray-600">Already signed up? <Link to="/login" state={{ next }} className="text-indigo-600 hover:underline">Log in</Link></p>
    </div>
  );
};

export default GuestSignUpPage;
