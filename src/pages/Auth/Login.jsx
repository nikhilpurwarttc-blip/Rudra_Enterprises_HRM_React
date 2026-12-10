import { useEffect, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, LockKeyhole, UserRound } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { setCredentials, selectIsAuthenticated } from '../../store/authSlice';
import { useLoginMutation } from '../../store/api';
import InputField from '../../components/InputField';
import Button from '../../components/Button';
import GlassCard from '../../components/GlassCard';
import ThemeToggle from '../../components/ThemeToggle';
import { useToast } from '../../contexts/ToastContext';
import { CSRF_URL } from '../../config/config';

const validateForm = ({ username, password }) => {
  const errors = {};
  if (!username.trim()) errors.username = 'Username is required.';
  if (!password) errors.password = 'Password is required.';
  else if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
  return errors;
};

const Login = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const toast = useToast();
  const [login, { isLoading, error, reset: resetLogin }] = useLoginMutation();
  const [form, setForm] = useState({ username: '', password: '' });
  const [validationErrors, setValidationErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [isPreparingSignIn, setIsPreparingSignIn] = useState(false);
  const [requestError, setRequestError] = useState('');
  const isSubmitting = isLoading || isPreparingSignIn;

  useEffect(() => {
    if (isAuthenticated) navigate('/', { replace: true });
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();

    const nextErrors = validateForm(form);

    setValidationErrors(nextErrors);
    setRequestError('');
    if (Object.keys(nextErrors).length > 0) {
      toast('Please correct the highlighted fields.', 'error');
      return;
    }

    setIsPreparingSignIn(true);
    try {
      const csrfResponse = await fetch(CSRF_URL, { credentials: 'include' });
      if (!csrfResponse.ok) {
        throw new Error('Secure sign-in setup failed. Please try again.');
      }

      const response = await login(form).unwrap();
      const user = response?.user?.data ?? response?.user;
      if (!user || typeof user !== 'object') {
        throw new Error('Sign-in succeeded, but the server did not return an account.');
      }
      dispatch(setCredentials({ user }));
      const returnPath = location.state?.from;
      navigate(typeof returnPath === 'string' && returnPath.startsWith('/') && !returnPath.startsWith('//')
        ? returnPath
        : '/', { replace: true });
    } catch (submitError) {
      if (submitError?.status !== 422) {
        setRequestError(
          submitError?.data?.message
          ?? (submitError?.status === 'FETCH_ERROR' || submitError instanceof TypeError
            ? 'Unable to connect to the server. Check your connection and try again.'
            : submitError?.message)
          ?? 'Unable to sign in. Please try again.',
        );
      }
    } finally {
      setIsPreparingSignIn(false);
    }
  };

  const validateField = (field, value) => {
    const fieldErrors = validateForm({ ...form, [field]: value });
    setValidationErrors((current) => ({ ...current, [field]: fieldErrors[field] }));
  };

  const apiValidationErrors = error?.status === 422 ? error.data?.errors || {} : {};
  const fieldError = (field) => {
    const apiError = apiValidationErrors[field];
    return validationErrors[field] || (Array.isArray(apiError) ? apiError[0] : apiError);
  };
  const generalError = requestError
    || (error && (error.status !== 422 || Object.keys(apiValidationErrors).length === 0)
      ? error.data?.message || (error.status === 'FETCH_ERROR' ? 'Unable to connect to the server.' : 'Unable to sign in.')
      : null);

  return (
    <main className="app-surface flex min-h-screen items-center justify-center px-4 py-8">
      {/* background image */}
      {/* <img src="/loginBG.avif" alt="" className="w-full h-full absolute inset-0 object-cover" /> */}
      <span className="max-w-3xs w-auto absolute right-4 bottom-4">
        <img src={`${import.meta.env.BASE_URL}favicon.png`} alt="HRM Logo" />
      </span>
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-between px-1">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[var(--color-accent)]">HRM Workspace</p>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">People, attendance, and payroll</p>
          </div>
          <ThemeToggle />
        </div>
        <GlassCard as="form" noValidate onSubmit={handleSubmit} className="p-6 sm:p-8 bg-white/2 opacity-100 transition-opacity">
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text)]">Sign in</h1>
          <p className="mt-2 mb-7 text-sm text-[var(--color-text-muted)]">Use your HRM account to continue.</p>
          <div className="space-y-4">
            <InputField
              label="Username"
              autoComplete="username"
              value={form.username}
              leftIcon={<UserRound size={18} aria-hidden="true" />}
              onChange={(event) => {
                setForm({ ...form, username: event.target.value });
                setValidationErrors((current) => ({ ...current, username: undefined }));
                setRequestError('');
                resetLogin();
              }}
              onBlur={(event) => validateField('username', event.target.value)}
              error={fieldError('username')}
              required
            />
            <InputField
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={form.password}
              leftIcon={<LockKeyhole size={18} aria-hidden="true" />}
              rightIcon={(
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="rounded p-1 text-[var(--color-text-muted)] transition hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-text)]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              )}
              onChange={(event) => {
                setForm({ ...form, password: event.target.value });
                setValidationErrors((current) => ({ ...current, password: undefined }));
                setRequestError('');
                resetLogin();
              }}
              onBlur={(event) => validateField('password', event.target.value)}
              error={fieldError('password')}
              required
            />
          </div>
          {generalError && <p role="alert" className="mt-4 text-sm text-[var(--color-danger)]">{generalError}</p>}
          <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="mt-6 w-full">
            {isSubmitting && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </GlassCard>
      </div>
    </main>
  );
};

export default Login;
