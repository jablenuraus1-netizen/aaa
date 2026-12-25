import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Activity } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { useAuthStore, AuthUser } from '../../store/auth.store';
import { useLanguage, LanguageToggle } from '../../i18n/LanguageContext';
import { Button, Card, Input } from '../../components/ui/Primitives';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});
type FormData = z.infer<typeof schema>;

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: 'super_admin@hospital.com', password: 'Admin@123' },
  });

  const onSubmit = async (values: FormData) => {
    setLoading(true);
    try {
      const data = await apiFetch<{ accessToken: string; refreshToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(data.user, data.accessToken, data.refreshToken);
      toast.success(`${t('Welcome back')}, ${data.user.firstName}!`);
      navigate('/');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('Login failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8 space-y-6 shadow-xl border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="h-10 w-10 rounded-xl bg-teal-500/10 text-teal-600 flex items-center justify-center">
              <Activity className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Evercare HMS</h1>
              <p className="text-xs text-slate-500">{t('Hospital Management System')}</p>
            </div>
          </div>
          <LanguageToggle />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('Email Address')}</label>
            <Input {...register('email')} type="email" placeholder="super_admin@hospital.com" />
            {errors.email && <p className="text-xs text-rose-500 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('Password')}</label>
            <Input {...register('password')} type="password" placeholder="••••••••" />
            {errors.password && <p className="text-xs text-rose-500 mt-1">{errors.password.message}</p>}
          </div>

          <Button type="submit" disabled={loading} className="w-full bg-teal-600 hover:bg-teal-700 text-white">
            {loading ? t('Signing in...') : t('Sign In')}
          </Button>
        </form>

        <div className="text-center pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500">
            {t('New staff member?')} <Link to="/register" className="text-teal-600 font-medium hover:underline">{t('Create account')}</Link>
          </p>
        </div>
      </Card>
    </div>
  );
}
