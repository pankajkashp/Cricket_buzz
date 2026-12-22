import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { api, DEMO_MATCH, type ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { User } from '../lib/types';

type Values = { name: string; email: string; password: string };
type Errors = Partial<Record<keyof Values, string>>;

/** The same rules as the server (which checks again), so a fan sees a mistake without waiting. */
function check(values: Values, signup: boolean): Errors {
  const errors: Errors = {};
  if (signup && !values.name.trim()) errors.name = 'Enter the name other fans will see.';
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = 'Enter an email address like name@example.com.';
  if (!values.password) errors.password = 'Enter your password.';
  else if (signup && values.password.length < 8) errors.password = 'Use at least 8 characters.';
  return errors;
}

function serverMessage(err: ApiError): string {
  if (err.status === 401) return 'Email or password is wrong.';
  if (err.status === 409) return 'This email already has an account. Sign in instead.';
  if (err.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
  return err.message;
}

function Field({ name, label, error, ...input }: { name: keyof Values; label: string; error: string | undefined } & React.ComponentProps<'input'>) {
  return (
    <div className="grid gap-1">
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      <input
        id={name}
        name={name}
        className="field"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${name}-error` : undefined}
        {...input}
      />
      {error && (
        <p id={`${name}-error`} className="text-sm text-wkt">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const signup = mode === 'signup';
  const { session, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { from = `/match/${DEMO_MATCH}`, reason } = (location.state ?? {}) as { from?: string; reason?: string };
  const [errors, setErrors] = useState<Errors>({});

  const submit = useMutation<{ token: string; user: User }, ApiError, Values>({
    mutationFn: ({ name, ...rest }) => api(`/auth/${mode}`, signup ? { name, ...rest } : rest),
    onSuccess: (result) => {
      signIn(result);
      void navigate(from, { replace: true });
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? '');
    const values = { name: text('name'), email: text('email'), password: text('password') };
    const found = check(values, signup);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) form.querySelector<HTMLInputElement>(`#${first}`)?.focus();
    else submit.mutate(values);
  }

  if (session && !submit.isPending) return <Navigate to={from} replace />;
  return (
    <main id="main" className="mx-auto w-full max-w-[420px] px-4 pb-24 pt-8">
      <h1 className="heading text-[38px]">{signup ? 'Create an account' : 'Sign in'}</h1>
      {reason && <p className="mt-2 text-muted">{reason}</p>}
      <form noValidate onSubmit={onSubmit} className="mt-6 grid gap-4">
        {signup && <Field name="name" label="Name" autoComplete="nickname" maxLength={60} error={errors.name} />}
        <Field name="email" label="Email" type="email" autoComplete="email" error={errors.email} />
        <Field name="password" label="Password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} error={errors.password} />
        {submit.error && (
          <p role="alert" className="border-l-2 border-wkt pl-3">
            {serverMessage(submit.error)}
          </p>
        )}
        <button type="submit" className="button" disabled={submit.isPending}>
          {submit.isPending ? 'One moment' : signup ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="mt-6 text-muted">
        {signup ? 'Already have one? ' : 'New here? '}
        <Link to={signup ? '/login' : '/signup'} state={location.state} className="font-semibold text-text underline underline-offset-4">
          {signup ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </main>
  );
}
