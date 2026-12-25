import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Ambulance,
  BarChart3,
  BedDouble,
  CheckCircle2,
  Download,
  Filter,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Stethoscope,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { KpiCard } from '../../components/ui/KpiCard';
import { downloadAuthFile } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtNumber, sortByNameAsc } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

const CATEGORIES = [
  'All',
  'Clinical',
  'Financial',
  'Operational',
  'Diagnostics & Pharmacy',
  'HR & Payroll',
  'Quality & Compliance',
] as const;

export function ReportsPage() {
  const { t, tn, isBn } = useLanguage();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const { data: profile } = useQuery<any>({
    queryKey: ['hospital-profile'],
    queryFn: () => apiFetch('/system/hospital-profile'),
  });

  const { data: analytics, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['comprehensive-analytics', category, startDate, endDate],
    queryFn: () => {
      const qs = new URLSearchParams({ category });
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      return apiFetch(`/system/reports/comprehensive-analytics?${qs.toString()}`);
    },
  });

  const kpis = analytics?.kpis ?? {};
  const clinical = analytics?.clinical ?? {};
  const financial = analytics?.financial ?? {};
  const operational = analytics?.operational ?? {};
  const diagPharm = analytics?.diagnosticsPharmacy ?? {};
  const hrPayroll = analytics?.hrPayroll ?? {};
  const quality = analytics?.qualityCompliance ?? {};

  const q = search.trim().toLowerCase();
  const matchesReport = (...parts: unknown[]) => {
    if (!q) return true;
    const hay = parts.map((p) => (typeof p === 'string' || typeof p === 'number' ? String(p) : JSON.stringify(p ?? ''))).join(' ').toLowerCase();
    return hay.includes(q);
  };

  const showClinical =
    (category === 'All' || category === 'Clinical') &&
    matchesReport('clinical opd ipd emergency triage maternity icu surgery ward occupancy', clinical, operational.wardOccupancy);
  const showFinancial =
    (category === 'All' || category === 'Financial') &&
    matchesReport('financial revenue ar aging receivable insurance tpa claims', financial);
  const showOperational =
    (category === 'All' || category === 'Operational') &&
    matchesReport('operational wards fleet appointments ambulance work orders', operational);
  const filteredPharmacyRows = useMemo(() => {
    const list = diagPharm.pharmacyFastMoving ?? [];
    if (!q) return list.slice(0, 5);
    const hits = list.filter((m: any) => matchesReport(m.name, m.generic, m.category, m.risk));
    return hits.slice(0, 10);
  }, [diagPharm.pharmacyFastMoving, q]);
  const showDiagPharm =
    (category === 'All' || category === 'Diagnostics & Pharmacy') &&
    (matchesReport('diagnostics pharmacy lab tat inventory risk medicine', diagPharm.labVolumeAndTat) ||
      filteredPharmacyRows.length > 0);
  const showHrPayroll =
    (category === 'All' || category === 'HR & Payroll') &&
    matchesReport('hr payroll staff headcount attendance department', hrPayroll);
  const showQuality =
    (category === 'All' || category === 'Quality & Compliance') &&
    matchesReport('quality compliance incidents sla audits grievances consents', quality);
  const showExports =
    !q || matchesReport('export csv downloads patients directory staff roster invoices ledger');
  const anyVisible =
    showClinical || showFinancial || showOperational || showDiagPharm || showHrPayroll || showQuality || showExports;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Print-Only Hospital Header */}
      <div className="hidden print:block p-6 mb-4 border-b border-slate-300 text-center space-y-1">
        <h1 className="text-xl font-bold">{isBn ? (profile?.hospitalNameBn ?? 'এভারকেয়ার হসপিটাল ঢাকা') : (profile?.hospitalNameEn ?? 'Evercare Hospital Dhaka')}</h1>
        <p className="text-xs text-slate-600">{profile?.address}, {profile?.city} · Phone: {profile?.primaryPhone}</p>
        <p className="text-xs font-semibold uppercase tracking-wider pt-1">Comprehensive Analytics &amp; Executive Report</p>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6] flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-emerald-600" />
            {t('Reports & Analytics Suite')}
          </h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
            {t('Live institutional data analytics across clinical, financial, operational, diagnostic, and compliance domains.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => refetch()} className="whitespace-nowrap shrink-0">
            <RefreshCw className="h-4 w-4" /> {t('Refresh')}
          </Button>
          <Button variant="secondary" onClick={handlePrint} className="whitespace-nowrap shrink-0">
            <Printer className="h-4 w-4" /> {t('Print / PDF')}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 print:grid-cols-4">
        <KpiCard
          title={t('Total Patients')}
          value={tn(kpis.totalPatients ?? 0)}
          icon={Users}
          tone="sky"
          loading={isLoading}
          subtitle="Registered EHR profiles"
          trendIcon="up"
        />
        <KpiCard
          title={t('Doctors')}
          value={tn(kpis.totalDoctors ?? 0)}
          icon={Stethoscope}
          tone="aqua"
          loading={isLoading}
          subtitle={
            (kpis.totalStaff ?? 0) > 0
              ? `${Math.round(((kpis.totalDoctors ?? 0) / (kpis.totalStaff ?? 1)) * 100)}% of total staff`
              : 'Active consultants'
          }
          trendIcon="none"
        />
        <KpiCard
          title={t('Total Staff')}
          value={tn(kpis.totalStaff ?? 0)}
          icon={UserCog}
          tone="butter"
          loading={isLoading}
          subtitle="Active employees & doctors"
          trendIcon="none"
        />
        <KpiCard
          title={t('IPD Admitted')}
          value={tn(kpis.activeAdmissions ?? 0)}
          icon={BedDouble}
          tone="lime"
          loading={isLoading}
          subtitle="Active inpatient stays"
          trendIcon="activity"
        />
        <KpiCard
          title={t('Total Billed')}
          value={fmtCurrency(kpis.totalRevenueBdt ?? 0)}
          icon={Receipt}
          tone="sky"
          loading={isLoading}
          subtitle="Gross invoice value"
          trendIcon="up"
        />
        <KpiCard
          title={t('Net Collected')}
          value={fmtCurrency(kpis.collectedRevenueBdt ?? 0)}
          icon={CheckCircle2}
          tone="lime"
          loading={isLoading}
          meta={
            (kpis.refundedBdt ?? 0) > 0
              ? `${t('Gross')} ${fmtCurrency(kpis.grossCollectedBdt ?? 0)} · −${fmtCurrency(kpis.refundedBdt ?? 0)} ${t('ref.')}`
              : undefined
          }
          subtitle="After refunds"
          progress={
            (kpis.totalRevenueBdt ?? 0) > 0
              ? Math.round(((kpis.collectedRevenueBdt ?? 0) / (kpis.totalRevenueBdt ?? 1)) * 100)
              : 0
          }
          progressLabel={`${(kpis.totalRevenueBdt ?? 0) > 0 ? Math.round(((kpis.collectedRevenueBdt ?? 0) / (kpis.totalRevenueBdt ?? 1)) * 100) : 0}% collected`}
          trendIcon="none"
        />
        <KpiCard
          title={t('Outstanding AR')}
          value={fmtCurrency(kpis.outstandingArBdt ?? 0)}
          icon={Wallet}
          tone="butter"
          loading={isLoading}
          subtitle="Awaiting settlement"
          progress={
            (kpis.totalRevenueBdt ?? 0) > 0
              ? Math.round(((kpis.outstandingArBdt ?? 0) / (kpis.totalRevenueBdt ?? 1)) * 100)
              : 0
          }
          badge={(kpis.outstandingArBdt ?? 0) > 0 ? { tone: 'warning', label: 'Receivable' } : { tone: 'ok', label: 'Clear' }}
          trendIcon="none"
        />
        <KpiCard
          title={t('Ambulances')}
          value={tn(kpis.ambulanceCount ?? 0)}
          icon={Ambulance}
          tone="aqua"
          loading={isLoading}
          subtitle="Emergency dispatch fleet"
          trendIcon="none"
        />
      </div>

      {/* Category Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F6F3EC] dark:bg-[#141824]">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 ${
                  active ? 'bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] shadow-sm' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t(cat)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reports, metrics..."
              className="pl-8 pr-8 py-1.5 text-xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="py-1.5 text-xs w-36" aria-label="Start date" />
            <span className="text-xs text-slate-400">to</span>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="py-1.5 text-xs w-36" aria-label="End date" />
            {(startDate || endDate) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="text-xs px-2 py-1"
              >
                Reset
              </Button>
            )}
          </div>
        </div>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to generate analytics reports.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-12 text-center text-sm text-slate-500">Aggregating live institutional datasets...</Card>
      ) : !anyVisible ? (
        <Card className="p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
            No report sections matched &ldquo;{search.trim()}&rdquo;
          </p>
          <p className="text-xs text-slate-500">
            Try clearing the search term or switching back to &ldquo;All&rdquo; categories.
          </p>
          <div className="pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSearch('');
                setCategory('All');
              }}
            >
              Clear Filters
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Clinical Domain */}
          {showClinical && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('Clinical Domain: OPD, IPD & Emergency')}</h2>
                <Badge tone="emerald">Live Data</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Emergency Triage Breakdown</p>
                  {(clinical.emergencyTriage ?? []).map((trio: any) => (
                    <div key={trio.level} className="flex justify-between text-xs">
                      <span>{trio.level}</span>
                      <span className="font-semibold tabular-nums">{trio.count} cases ({trio.percentage}%)</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Maternity &amp; ICU Metrics</p>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between"><span>Deliveries / C-Sections:</span><span className="font-semibold">{clinical.maternityStats?.deliveries} ({clinical.maternityStats?.cSections} C-S)</span></div>
                    <div className="flex justify-between"><span>ICU Occupancy Rate:</span><span className="font-semibold">{clinical.icuUtilization?.occupancyRate}%</span></div>
                    <div className="flex justify-between"><span>Avg Ventilator Days:</span><span className="font-semibold">{clinical.icuUtilization?.avgVentilatorDays} days</span></div>
                    <div className="flex justify-between"><span>Surgery Success Rate:</span><span className="font-semibold text-emerald-600">{clinical.surgeryVolume?.successRate}%</span></div>
                  </div>
                </div>
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Inpatient Ward Occupancy</p>
                  {(operational.wardOccupancy ?? []).slice(0, 3).map((w: any) => (
                    <div key={w.wardName} className="flex justify-between text-xs">
                      <span>{w.wardName}</span>
                      <span className="font-semibold tabular-nums">{w.occupied}/{w.capacity} beds ({w.occupancyRate}%)</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {/* Financial Domain */}
          {showFinancial && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('Financial Domain: Revenue, AR Aging & AP Payables (৳ BDT)')}</h2>
                <Badge tone="emerald">Live Data</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Accounts Receivable (AR) Aging</p>
                  {(financial.arAging ?? []).map((ar: any) => (
                    <div key={ar.bracket} className="flex justify-between text-xs">
                      <span>{ar.bracket}</span>
                      <span className="font-semibold tabular-nums text-[#232A3F] dark:text-[#EEF0F6]">{fmtCurrency(ar.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Insurance TPA Claims Status</p>
                  {(financial.insuranceClaims ?? []).map((cl: any) => (
                    <div key={cl.provider} className="flex justify-between text-xs">
                      <span>{cl.provider}</span>
                      <span className="font-semibold tabular-nums text-emerald-600">Appr: {fmtCurrency(cl.approved)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {/* Operational Domain */}
          {showOperational && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('Operational Domain: Wards, Fleet & Appointments')}</h2>
                <Badge tone="emerald">Live Data</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-1.5">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">Appointment Conversion</p>
                  <p>Total Scheduled: <span className="font-bold">{operational.appointmentStats?.total}</span></p>
                  <p>Completed: <span className="font-bold text-emerald-600">{operational.appointmentStats?.completed}</span></p>
                  <p>No-Show Rate: <span className="font-bold text-rose-600">{operational.appointmentStats?.noShowRate ?? 0}%</span> <span className="text-slate-500">({operational.appointmentStats?.noShow ?? 0})</span></p>
                </div>
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-1.5">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">Ambulance Fleet Status</p>
                  {(operational.ambulanceSummary ?? []).map((am: any) => (
                    <div key={am.plate} className="flex justify-between">
                      <span>{am.plate} ({am.type})</span>
                      <Badge tone={am.status === 'AVAILABLE' ? 'emerald' : 'amber'}>{am.status}</Badge>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-1.5">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">Facility Work Orders</p>
                  {(operational.facilityWorkOrders ?? []).slice(0, 3).map((wo: any, idx: number) => (
                    <div key={idx} className="flex justify-between">
                      <span className="truncate">{wo.title}</span>
                      <span className="font-semibold">{wo.priority}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {/* Diagnostics & Pharmacy */}
          {showDiagPharm && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('Diagnostics & Pharmacy: Lab TAT & Inventory Risk')}</h2>
                <Badge tone="emerald">Live Data</Badge>
              </div>
              <div className="w-full overflow-x-auto hms-scroll">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#F6F3EC]/70 dark:bg-[#141824]/70 text-[11px] font-bold uppercase tracking-wider text-[#232A3F]/65 dark:text-[#EEF0F6]/65 whitespace-nowrap border-b border-[#232A3F]/10 dark:border-[#EEF0F6]/10">
                    <tr>
                      <th className="px-3.5 py-2.5 text-left">Medicine / Item</th>
                      <th className="px-3.5 py-2.5 text-left">Category</th>
                      <th className="px-3.5 py-2.5 text-right">Unit Price (৳)</th>
                      <th className="px-3.5 py-2.5 text-right">Stock Qty</th>
                      <th className="px-3.5 py-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/10">
                    {filteredPharmacyRows.map((m: any, idx: number) => (
                      <tr key={idx} className="hover:bg-[#F6F3EC]/50 dark:hover:bg-[#252D42]/40">
                        <td className="px-3.5 py-2.5 font-medium">{m.name} <span className="text-slate-400">({m.generic})</span></td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">{m.category}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtCurrency(m.unitPrice)}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold whitespace-nowrap">{m.inStock}</td>
                        <td className="px-3.5 py-2.5 text-center whitespace-nowrap"><Badge tone={m.risk === 'LOW_STOCK' ? 'rose' : 'emerald'}>{m.risk}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* HR & Payroll */}
          {showHrPayroll && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('HR & Payroll: Staff Headcount & Attendance')}</h2>
                <Badge tone="emerald">Live Data</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">Attendance Summary</p>
                  <div className="flex justify-between"><span>Present Today:</span><span className="font-bold text-emerald-600">{hrPayroll.attendanceSummary?.present}</span></div>
                  <div className="flex justify-between"><span>Absent:</span><span className="font-bold text-rose-600">{hrPayroll.attendanceSummary?.absent}</span></div>
                  <div className="flex justify-between"><span>Late Arrivals:</span><span className="font-bold text-amber-600">{hrPayroll.attendanceSummary?.late}</span></div>
                </div>
                <div className="rounded-lg bg-[#F6F3EC]/70 dark:bg-[#141824]/70 p-4 space-y-2">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">Department Headcounts</p>
                  {(hrPayroll.headcount ?? []).slice(0, 4).map((h: any) => (
                    <div key={h.department} className="flex justify-between">
                      <span>{h.department}</span>
                      <span className="font-bold tabular-nums">{h.count} staff</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {/* Quality & Compliance */}
          {showQuality && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('Quality & Compliance: Incidents, SLAs & Audits')}</h2>
                <Badge tone="emerald">Live Data</Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded-[16px] bg-[#FBEBB5] text-[#232A3F] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">Incident Reports</p>
                  <p className="text-xl font-extrabold font-mono mt-1">{quality.qualitySummary?.incidentsCount ?? 0}</p>
                </div>
                <div className="rounded-[16px] bg-[#CFE5F8] text-[#232A3F] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">Grievances Logged</p>
                  <p className="text-xl font-extrabold font-mono mt-1">{quality.qualitySummary?.grievancesCount ?? 0}</p>
                </div>
                <div className="rounded-[16px] bg-[#E3F1BC] text-[#232A3F] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">Consents Signed</p>
                  <p className="text-xl font-extrabold font-mono mt-1">{quality.qualitySummary?.consentsSigned ?? 0}</p>
                </div>
                <div className="rounded-[16px] bg-[#CDEFE8] text-[#232A3F] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">Clinical Compliance</p>
                  <p className="text-xl font-extrabold font-mono mt-1">{quality.qualitySummary?.avgCompliance ?? 0}%</p>
                </div>
              </div>
            </Card>
          )}

          {/* Quick Export Downloads */}
          {showExports && (
            <Card className="p-5 space-y-3 print:hidden">
              <h2 className="font-bold text-base text-[#232A3F] dark:text-[#EEF0F6]">{t('One-Click CSV Report Downloads')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { title: 'Patients Directory', url: '/api/patients/export/csv', filename: 'patients-export.csv' },
                  { title: 'Staff Roster', url: '/api/employees/export/csv', filename: 'employees-export.csv' },
                  { title: 'Invoices Ledger', url: '/api/billing/export/csv', filename: 'invoices-export.csv' },
                ].map((ex) => (
                  <div key={ex.url} className="rounded-2xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{t(ex.title)}</span>
                    <Button variant="secondary" onClick={() => downloadAuthFile(ex.url, ex.filename)} className="text-xs px-2.5 py-1 whitespace-nowrap">
                      <Download className="h-3.5 w-3.5" /> CSV
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
