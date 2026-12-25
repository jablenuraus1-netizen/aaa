import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarCheck,
  FileHeart,
  FileText,
  HeartPulse,
  Stethoscope,
  UserRound,
} from 'lucide-react';

const CLINICAL_ROUTES = [
  { to: '/patients', label: 'Patient Directory', icon: UserRound, tag: 'Patients' },
  { to: '/appointments', label: 'Appointments', icon: CalendarCheck, tag: 'Queue' },
  { to: '/emr', label: 'Medical Records', icon: FileHeart, tag: 'EMR' },
  { to: '/doctors', label: 'Doctors', icon: Stethoscope, tag: 'Duty' },
  { to: '/prescriptions', label: 'Prescriptions', icon: FileText, tag: 'Rx' },
  { to: '/vitals', label: 'Vitals & Triage', icon: HeartPulse, tag: 'NEWS2' },
];

export function ClinicalQuickBar() {
  const location = useLocation();
  const navigate = useNavigate();

  const isClinicalRoute = CLINICAL_ROUTES.some((r) => location.pathname === r.to);

  if (!isClinicalRoute) return null;

  return (
    <div className="mb-4 rounded-[20px] bg-white dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-2 sm:p-2.5 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2 pl-1.5 shrink-0">
          <span className="h-7 w-7 rounded-xl bg-[#7FD1C3]/20 text-[#232A3F] dark:text-[#7FD1C3] flex items-center justify-center shrink-0">
            <Stethoscope className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-xs font-bold text-[#232A3F] dark:text-[#EEF0F6] leading-none">
              Front Desk &amp; Clinical
            </h2>
            <p className="text-[10.5px] text-[#232A3F]/60 dark:text-[#EEF0F6]/60 leading-tight mt-0.5">
              6 Core Clinical Modules
            </p>
          </div>
        </div>

        {/* 6 Friendly Module Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 hms-scroll">
          {CLINICAL_ROUTES.map((route) => {
            const Icon = route.icon;
            const active = location.pathname === route.to;
            return (
              <button
                key={route.to}
                type="button"
                onClick={() => navigate(route.to)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                  active
                    ? 'bg-[#7FD1C3] text-[#232A3F] shadow-xs font-bold'
                    : 'text-[#232A3F]/70 dark:text-[#EEF0F6]/70 hover:bg-[#F6F3EC] dark:hover:bg-[#141824] hover:text-[#232A3F] dark:hover:text-[#EEF0F6]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#232A3F]' : 'opacity-70'}`} />
                <span>{route.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
