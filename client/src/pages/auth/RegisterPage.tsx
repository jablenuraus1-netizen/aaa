import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { useLanguage, LanguageToggle } from '../../i18n/LanguageContext';
import { Button, Card, Input } from '../../components/ui/Primitives';

const schema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8, 'Minimum 8 characters'),
});
type FormData = z.infer<typeof schema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormData) => {
    setLoading(true);
    try {
      await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(values) });
      toast.success(t('Account created! Please sign in.'));
      navigate('/login');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8 space-y-5 border-slate-200 dark:border-slate-800 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">{t('Staff Registration')}</h1>
          <LanguageToggle />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('First Name')}</label>
              <Input {...register('firstName')} placeholder="Jane" />
              {errors.firstName && <p className="text-xs text-rose-500 mt-0.5">{errors.firstName.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('Last Name')}</label>
              <Input {...register('lastName')} placeholder="Doe" />
              {errors.lastName && <p className="text-xs text-rose-500 mt-0.5">{errors.lastName.message}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('Email Address')}</label>
            <Input {...register('email')} type="email" placeholder="jane.doe@hospital.com" />
            {errors.email && <p className="text-xs text-rose-500 mt-0.5">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('Phone Number')}</label>
            <Input {...register('phone')} placeholder="+880 1700 000000" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('Password')}</label>
            <Input {...register('password')} type="password" placeholder="••••••••" />
            {errors.password && <p className="text-xs text-rose-500 mt-0.5">{errors.password.message}</p>}
          </div>

          <Button type="submit" disabled={loading} className="w-full bg-teal-600 hover:bg-teal-700 text-white mt-2">
            {loading ? t('Creating account...') : t('Register Staff Account')}
          </Button>
        </form>

        <div className="text-center pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500">
            {t('Already have an account?')} <Link to="/login" className="text-teal-600 font-medium hover:underline">{t('Sign in')}</Link>
          </p>
        </div>
      </Card>
    </div>
  );
}
