import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit2,
  ExternalLink,
  LogOut,
  MapPin,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useFirebase } from '../firebase/FirebaseProvider';
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  GoogleCalendarAuthError,
  listGoogleCalendarEvents,
  listGoogleCalendars,
  updateGoogleCalendarEvent,
  type CalendarEventMutationInput,
  type GoogleCalendarEvent,
  type GoogleCalendarListEntry,
} from '../../lib/googleCalendar';
import { fmtDateTime, fmtDoctorName } from '../../lib/utils';
import { Badge, Button, Card, Input, Select, Skeleton } from '../ui/Primitives';
import { QuickModal } from '../ui/QuickModal';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';

interface GoogleCalendarWorkspaceProps {
  appointments: any[];
}

type PendingMutation =
  | {
      type: 'create';
      calendarId: string;
      calendarName: string;
      input: CalendarEventMutationInput;
      sourceLabel?: string;
    }
  | {
      type: 'update';
      calendarId: string;
      calendarName: string;
      eventId: string;
      originalSummary: string;
      input: CalendarEventMutationInput;
    }
  | {
      type: 'delete';
      calendarId: string;
      calendarName: string;
      event: GoogleCalendarEvent;
    };

function toLocalDateTimeValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatEventTimeRange(ev: GoogleCalendarEvent): string {
  const startRaw = ev.start.dateTime || ev.start.date;
  const endRaw = ev.end.dateTime || ev.end.date;
  if (!startRaw) return 'Time unavailable';
  if (ev.start.date && !ev.start.dateTime) {
    return `${ev.start.date} (All day)`;
  }
  const start = new Date(startRaw);
  const end = endRaw ? new Date(endRaw) : null;
  const datePart = start.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const startTime = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const endTime = end ? end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  return endTime ? `${datePart} · ${startTime} – ${endTime}` : `${datePart} · ${startTime}`;
}

export function GoogleCalendarWorkspace({ appointments }: GoogleCalendarWorkspaceProps) {
  const {
    firebaseUser,
    authReady,
    signingIn,
    workspaceAccessToken,
    signInWithGoogle,
    signOutFirebase,
    invalidateWorkspaceToken,
  } = useFirebase();

  const isCheckingAuth = !authReady;
  const needsAuth = !firebaseUser || !workspaceAccessToken;

  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [calendars, setCalendars] = useState<GoogleCalendarListEntry[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('primary');
  const [events, setEvents] = useState<GoogleCalendarEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Event editor modal (leads to explicit confirmation dialog before mutating)
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<GoogleCalendarEvent | null>(null);
  const [draft, setDraft] = useState({
    summary: '',
    location: '',
    description: '',
    startLocal: toLocalDateTimeValue(),
    endLocal: toLocalDateTimeValue(new Date(Date.now() + 90 * 60 * 1000).toISOString()),
  });

  // Explicit confirmation modal required for all creates/updates/deletes
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const selectedCalendarName = useMemo(() => {
    const found = calendars.find((c) => c.id === selectedCalendarId);
    if (found) return found.primary ? `${found.summary} (Primary)` : found.summary;
    return selectedCalendarId === 'primary' ? 'Primary Calendar' : selectedCalendarId;
  }, [calendars, selectedCalendarId]);

  const upcomingAppointments = useMemo(() => {
    return [...appointments]
      .filter((a) => ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'].includes(a.status))
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
      .slice(0, 8);
  }, [appointments]);

  const loadWorkspaceData = useCallback(
    async (calId = selectedCalendarId) => {
      if (!workspaceAccessToken) return;
      setLoadingEvents(true);
      setApiError(null);
      try {
        const [calList, evList] = await Promise.all([
          listGoogleCalendars(workspaceAccessToken),
          listGoogleCalendarEvents(workspaceAccessToken, calId, { maxResults: 25 }),
        ]);
        setCalendars(calList);
        setEvents(evList);
      } catch (err) {
        if (err instanceof GoogleCalendarAuthError) {
          setAuthNotice(err.message);
          invalidateWorkspaceToken();
          setCalendars([]);
          setEvents([]);
        } else {
          setApiError(err instanceof Error ? err.message : 'Unable to load Google Calendar events.');
        }
      } finally {
        setLoadingEvents(false);
      }
    },
    [workspaceAccessToken, selectedCalendarId, invalidateWorkspaceToken],
  );

  useEffect(() => {
    if (!needsAuth) {
      void loadWorkspaceData(selectedCalendarId);
    } else {
      setCalendars([]);
      setEvents([]);
    }
  }, [needsAuth, selectedCalendarId, loadWorkspaceData]);

  const handleGoogleLogin = async () => {
    setAuthNotice(null);
    try {
      await signInWithGoogle();
      toast.success('Connected to Google Calendar');
    } catch (err) {
      console.error('Google Calendar sign-in failed:', err);
      setAuthNotice('Sign-in was canceled or blocked. Please allow pop-ups and try again.');
    }
  };

  const openNewEventEditor = () => {
    setEditingEvent(null);
    const start = new Date(Date.now() + 60 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    setDraft({
      summary: '',
      location: 'Evercare Main Campus',
      description: '',
      startLocal: toLocalDateTimeValue(start.toISOString()),
      endLocal: toLocalDateTimeValue(end.toISOString()),
    });
    setEditorOpen(true);
  };

  const openEditEventEditor = (ev: GoogleCalendarEvent) => {
    setEditingEvent(ev);
    const startIso = ev.start.dateTime || (ev.start.date ? `${ev.start.date}T09:00:00` : undefined);
    const endIso = ev.end.dateTime || (ev.end.date ? `${ev.end.date}T10:00:00` : undefined);
    setDraft({
      summary: ev.summary ?? '',
      location: ev.location ?? '',
      description: ev.description ?? '',
      startLocal: toLocalDateTimeValue(startIso),
      endLocal: toLocalDateTimeValue(endIso),
    });
    setEditorOpen(true);
  };

  const handleEditorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const startDate = new Date(draft.startLocal);
    const endDate = new Date(draft.endLocal);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      toast.error('Please enter valid start and end dates.');
      return;
    }
    if (endDate <= startDate) {
      toast.error('End time must be after start time.');
      return;
    }

    const input: CalendarEventMutationInput = {
      summary: draft.summary.trim(),
      location: draft.location.trim() || undefined,
      description: draft.description.trim() || undefined,
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
    };

    setEditorOpen(false);

    if (editingEvent) {
      setPendingMutation({
        type: 'update',
        calendarId: selectedCalendarId,
        calendarName: selectedCalendarName,
        eventId: editingEvent.id,
        originalSummary: editingEvent.summary || '(Untitled event)',
        input,
      });
    } else {
      setPendingMutation({
        type: 'create',
        calendarId: selectedCalendarId,
        calendarName: selectedCalendarName,
        input,
      });
    }
  };

  const requestSyncAppointment = (appt: any) => {
    const patientName = appt.patient
      ? `${appt.patient.firstName} ${appt.patient.lastName}`
      : 'Patient';
    const doctorName = appt.doctor ? fmtDoctorName(appt.doctor) : 'Attending Doctor';
    const start = new Date(appt.scheduledAt);
    const durationMin = Number(appt.durationMin || 30);
    const end = new Date(start.getTime() + durationMin * 60 * 1000);

    setPendingMutation({
      type: 'create',
      calendarId: selectedCalendarId,
      calendarName: selectedCalendarName,
      sourceLabel: `Appointment #${appt.queueNumber ?? '—'}`,
      input: {
        summary: `OPD Consultation: ${patientName} (${doctorName})`,
        location: 'Evercare HMS Outpatient Clinic',
        description: [
          `Appointment Token: #${appt.queueNumber ?? '—'}`,
          `Patient: ${patientName}${appt.patient?.patientCode ? ` (${appt.patient.patientCode})` : ''}`,
          `Doctor: ${doctorName}`,
          appt.reason ? `Reason: ${appt.reason}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        startIso: start.toISOString(),
        endIso: end.toISOString(),
      },
    });
  };

  const executeConfirmedMutation = async () => {
    if (!pendingMutation || !workspaceAccessToken) return;
    setMutating(true);
    try {
      if (pendingMutation.type === 'create') {
        await createGoogleCalendarEvent(
          workspaceAccessToken,
          pendingMutation.calendarId,
          pendingMutation.input,
        );
        toast.success('Event added to Google Calendar');
      } else if (pendingMutation.type === 'update') {
        await updateGoogleCalendarEvent(
          workspaceAccessToken,
          pendingMutation.calendarId,
          pendingMutation.eventId,
          pendingMutation.input,
        );
        toast.success('Google Calendar event updated');
      } else if (pendingMutation.type === 'delete') {
        await deleteGoogleCalendarEvent(
          workspaceAccessToken,
          pendingMutation.calendarId,
          pendingMutation.event.id,
        );
        toast.success('Event deleted from Google Calendar');
      }
      setPendingMutation(null);
      await loadWorkspaceData(selectedCalendarId);
    } catch (err) {
      if (err instanceof GoogleCalendarAuthError) {
        setPendingMutation(null);
        setAuthNotice(err.message);
        invalidateWorkspaceToken();
      } else {
        toast.error(err instanceof Error ? err.message : 'Google Calendar update failed');
      }
    } finally {
      setMutating(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <Card className="p-6 space-y-4 rounded-[20px]">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
        <div className="grid sm:grid-cols-2 gap-4">
          <Skeleton className="h-32 rounded-[16px]" />
          <Skeleton className="h-32 rounded-[16px]" />
        </div>
      </Card>
    );
  }

  if (needsAuth) {
    return (
      <Card className="p-8 rounded-[20px]">
        <div className="max-w-xl mx-auto text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#CDEFE8] dark:bg-[#7FD1C3]/20 text-[#115E59] dark:text-[#7FD1C3]">
            <CalendarIcon className="h-7 w-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">
              Connect Google Calendar
            </h2>
            <p className="text-sm text-[#232A3F]/70 dark:text-[#EEF0F6]/70">
              Sign in with your Google account to view your subscribed Google Calendars, inspect
              upcoming events, sync Evercare HMS appointments, and manage schedule entries with
              explicit confirmation.
            </p>
          </div>

          {authNotice && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3.5 py-2.5 text-left text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{authNotice}</span>
            </div>
          )}

          <div className="flex flex-col items-center gap-3 pt-1">
            <GoogleSignInButton onClick={handleGoogleLogin} loading={signingIn} />
            <p className="text-[11px] text-[#232A3F]/55 dark:text-[#EEF0F6]/55">
              Access tokens remain strictly in browser memory for your active session.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5 rounded-[20px]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge tone="emerald">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Google Calendar Connected
            </Badge>
            <span className="text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75">
              {firebaseUser.email || firebaseUser.displayName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedCalendarId}
              onChange={(e) => setSelectedCalendarId(e.target.value)}
              aria-label="Select Google Calendar"
              className="min-w-[210px]"
            >
              {calendars.length === 0 ? (
                <option value="primary">Primary Calendar</option>
              ) : (
                calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.primary ? `${c.summary} (Primary)` : c.summary}
                  </option>
                ))
              )}
            </Select>

            <Button
              type="button"
              variant="secondary"
              disabled={loadingEvents}
              onClick={() => void loadWorkspaceData(selectedCalendarId)}
            >
              <RefreshCw className={`h-4 w-4 ${loadingEvents ? 'animate-spin' : ''}`} />
              Refresh
            </Button>

            <Button type="button" onClick={openNewEventEditor}>
              <CalendarPlus className="h-4 w-4" />
              New Event
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await signOutFirebase();
                toast.success('Disconnected Google Calendar');
              }}
            >
              <LogOut className="h-4 w-4" />
              Disconnect
            </Button>
          </div>
        </div>
      </Card>

      {apiError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{apiError}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => void loadWorkspaceData()}>
              Retry
            </Button>
            <Button type="button" variant="secondary" onClick={handleGoogleLogin}>
              Re-authenticate
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Live Google Calendar Events */}
        <Card className="xl:col-span-7 p-5 rounded-[20px] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                Upcoming Events · {selectedCalendarName}
              </h2>
              <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                Live events fetched directly from Google Calendar
              </p>
            </div>
            <Badge tone="neutral">{events.length} upcoming</Badge>
          </div>

          {loadingEvents ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Skeleton key={idx} className="h-20 rounded-[14px]" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-[#232A3F]/15 dark:border-[#EEF0F6]/15 py-10 px-4 text-center space-y-2">
              <CalendarIcon className="h-8 w-8 mx-auto text-[#232A3F]/35 dark:text-[#EEF0F6]/35" />
              <p className="text-sm font-medium text-[#232A3F] dark:text-[#EEF0F6]">
                No upcoming events on this calendar
              </p>
              <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
                Create a new event or sync a hospital appointment from the panel on the right.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1 hms-scroll">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/55 dark:bg-[#141824]/60 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">
                        {ev.summary || '(No title)'}
                      </p>
                      <p className="inline-flex items-center gap-1.5 text-xs text-[#232A3F]/70 dark:text-[#EEF0F6]/70 mt-0.5">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>{formatEventTimeRange(ev)}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg text-[#232A3F]/65 dark:text-[#EEF0F6]/65 hover:bg-white dark:hover:bg-[#1D2334]"
                          title="Open in Google Calendar"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditEventEditor(ev)}
                        className="p-1.5 rounded-lg text-[#232A3F]/70 dark:text-[#EEF0F6]/70 hover:bg-white dark:hover:bg-[#1D2334]"
                        title="Edit event"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingMutation({
                            type: 'delete',
                            calendarId: selectedCalendarId,
                            calendarName: selectedCalendarName,
                            event: ev,
                          })
                        }
                        className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Delete event"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {ev.location && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{ev.location}</span>
                    </p>
                  )}

                  {ev.description && (
                    <p className="text-xs text-[#232A3F]/65 dark:text-[#EEF0F6]/65 line-clamp-2 whitespace-pre-line">
                      {ev.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Sync Hospital OPD Appointments to Google Calendar */}
        <Card className="xl:col-span-5 p-5 rounded-[20px] space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
              Sync HMS Appointments
            </h2>
            <p className="text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
              Push scheduled Evercare appointments to {selectedCalendarName} (asks confirmation before adding)
            </p>
          </div>

          {upcomingAppointments.length === 0 ? (
            <p className="text-xs text-[#232A3F]/55 dark:text-[#EEF0F6]/55 py-8 text-center">
              No active scheduled appointments available to sync.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1 hms-scroll">
              {upcomingAppointments.map((a) => {
                const patientName = a.patient
                  ? `${a.patient.firstName} ${a.patient.lastName}`
                  : 'Patient';
                const doctorName = a.doctor ? fmtDoctorName(a.doctor) : 'Doctor';
                return (
                  <div
                    key={a.id}
                    className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">
                        #{a.queueNumber ?? '—'} · {patientName}
                      </p>
                      <p className="text-[11px] text-[#232A3F]/65 dark:text-[#EEF0F6]/65 truncate">
                        {doctorName} · {fmtDateTime(a.scheduledAt)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      className="shrink-0 text-xs px-2.5 py-1.5"
                      onClick={() => requestSyncAppointment(a)}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Sync
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Create / Edit Event Form Modal */}
      {editorOpen && (
        <QuickModal
          title={editingEvent ? 'Edit Google Calendar Event' : 'Create Google Calendar Event'}
          onClose={() => setEditorOpen(false)}
        >
          <form onSubmit={handleEditorSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                Event Title *
              </label>
              <Input
                required
                placeholder="OPD Consultation / Clinical Rounds"
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                  Start *
                </label>
                <Input
                  required
                  type="datetime-local"
                  value={draft.startLocal}
                  onChange={(e) => setDraft({ ...draft, startLocal: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                  End *
                </label>
                <Input
                  required
                  type="datetime-local"
                  value={draft.endLocal}
                  onChange={(e) => setDraft({ ...draft, endLocal: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                Location
              </label>
              <Input
                placeholder="Evercare Main Campus, Clinic Room 204"
                value={draft.location}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#232A3F]/75 dark:text-[#EEF0F6]/75 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Optional clinical or scheduling notes..."
                className="w-full rounded-xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-white dark:bg-[#141824] px-3 py-2 text-sm text-[#232A3F] dark:text-[#EEF0F6] focus:outline-none focus:ring-2 focus:ring-[#7FD1C3]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                {editingEvent ? 'Review Changes' : 'Review & Confirm'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Mandatory Explicit Confirmation Modal for Create / Update / Delete */}
      {pendingMutation && (
        <QuickModal
          title={
            pendingMutation.type === 'delete'
              ? 'Confirm Google Calendar Deletion'
              : pendingMutation.type === 'update'
                ? 'Confirm Google Calendar Update'
                : 'Confirm Adding Google Calendar Event'
          }
          onClose={() => {
            if (!mutating) setPendingMutation(null);
          }}
        >
          <div className="space-y-4 text-sm">
            {pendingMutation.type === 'delete' ? (
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Are you sure you want to permanently delete{' '}
                    <strong>{pendingMutation.event.summary || '(Untitled event)'}</strong> from{' '}
                    <strong>{pendingMutation.calendarName}</strong>? This action cannot be undone.
                  </span>
                </div>
                <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3 text-xs space-y-1">
                  <p>
                    <strong>Time:</strong> {formatEventTimeRange(pendingMutation.event)}
                  </p>
                  {pendingMutation.event.location && (
                    <p>
                      <strong>Location:</strong> {pendingMutation.event.location}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#232A3F]/75 dark:text-[#EEF0F6]/75">
                  {pendingMutation.type === 'update'
                    ? `Confirm updating event "${pendingMutation.originalSummary}" in ${pendingMutation.calendarName}:`
                    : `Confirm adding this event${pendingMutation.sourceLabel ? ` (${pendingMutation.sourceLabel})` : ''} to ${pendingMutation.calendarName}:`}
                </p>
                <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3.5 text-xs space-y-1.5">
                  <p>
                    <strong>Title:</strong> {pendingMutation.input.summary}
                  </p>
                  <p>
                    <strong>Starts:</strong> {fmtDateTime(pendingMutation.input.startIso)}
                  </p>
                  <p>
                    <strong>Ends:</strong> {fmtDateTime(pendingMutation.input.endIso)}
                  </p>
                  {pendingMutation.input.location && (
                    <p>
                      <strong>Location:</strong> {pendingMutation.input.location}
                    </p>
                  )}
                  {pendingMutation.input.description && (
                    <p className="whitespace-pre-line">
                      <strong>Notes:</strong> {pendingMutation.input.description}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={mutating}
                onClick={() => setPendingMutation(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={pendingMutation.type === 'delete' ? 'danger' : 'primary'}
                disabled={mutating}
                onClick={() => void executeConfirmedMutation()}
              >
                {mutating
                  ? 'Processing…'
                  : pendingMutation.type === 'delete'
                    ? 'Delete Event'
                    : pendingMutation.type === 'update'
                      ? 'Confirm Update'
                      : 'Confirm & Add Event'}
              </Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
