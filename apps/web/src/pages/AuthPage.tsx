import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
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

/** What happened and what to do next. A 401 never says which of the two is wrong: that would tell a stranger who has an account. */
function serverMessage(err: ApiError): string {
  if (err.status === 401) return 'This email and password do not match. Tap the eye to check what you typed. No account yet? Create one below.';
  if (err.status === 409) {
    return 'This email already has an account, so no new one was made. Sign in with the password you chose the first time, or use another email.';
  }
  if (err.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
  return err.message;
}

type FieldProps = { name: keyof Values; label: string; error: string | undefined; hint?: string | undefined } & React.ComponentProps<'input'>;

function Field({ name, label, error, hint, type, ...input }: FieldProps) {
  const [visible, setVisible] = useState(false); // only used by the password
  const Icon = visible ? EyeOff : Eye;
  const note = error ?? hint;
  return (
    <div className="grid gap-1">
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={name}
          name={name}
          type={visible ? 'text' : type}
          className={`field ${type === 'password' ? 'pr-12' : ''}`}
          aria-invalid={Boolean(error)}
          aria-describedby={note ? `${name}-note` : undefined}
          {...input}
        />
        {type === 'password' && (
          <button
            type="button"
            aria-label={visible ? 'Hide what I typed' : 'Show what I typed'}
            onClick={() => setVisible(!visible)}
            className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted"
          >
            <Icon size={20} aria-hidden />
          </button>
        )}
      </div>
      {note && (
        <p id={`${name}-note`} className={`text-sm ${error ? 'text-wkt' : 'text-muted'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

/** Both routes, /login and /signup, show this one form. So what the fan typed is still there after switching. */
export function AuthPage() {
  const { session, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const signup = location.pathname === '/signup';
  const state = (location.state ?? {}) as { from?: string; reason?: string };
  const { from = `/match/${DEMO_MATCH}`, reason } = state;
  const [errors, setErrors] = useState<Errors>({});

  const submit = useMutation<{ token: string; user: User }, ApiError, Values>({
    mutationFn: ({ name, ...rest }) => api(signup ? '/auth/signup' : '/auth/login', signup ? { name, ...rest } : rest),
    onSuccess: (result) => {
      signIn(result);
      void navigate(from, { replace: true });
    },
  });

  const other = {
    to: signup ? '/login' : '/signup',
    state,
    onClick() {
      submit.reset(); // the message was about the other form
      setErrors({});
    },
  };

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
        <Field
          name="password"
          label="Password"
          type="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          hint={signup ? 'At least 8 characters.' : undefined}
          error={errors.password}
        />
        {submit.error && (
          <div role="alert" className="grid gap-3 border-l-2 border-wkt pl-3">
            <p>{serverMessage(submit.error)}</p>
            {submit.error.status === 409 && (
              <Link {...other} className="button button-quiet w-fit">
                Sign in with this email
              </Link>
            )}
          </div>
        )}
        <button type="submit" className="button" disabled={submit.isPending}>
          {submit.isPending ? 'One moment' : signup ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="mt-6 text-muted">
        {signup ? 'Already have one? ' : 'New here? '}
        <Link {...other} className="font-semibold text-text underline underline-offset-4">
          {signup ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </main>
  );
}
