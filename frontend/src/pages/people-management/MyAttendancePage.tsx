import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock3,
  FileText,
  MapPin,
  Navigation,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { peopleApi, type MyAttendanceSnapshot } from '../../services/peopleApi';

type GpsPoint = { latitude: number; longitude: number };

function formatTime(value?: string | null) {
  return value
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(value))
    : '—';
}

function locationUrl(latitude?: number | null, longitude?: number | null) {
  return latitude == null || longitude == null
    ? undefined
    : `https://maps.google.com/?q=${latitude},${longitude}`;
}

function getCurrentLocation(): Promise<GpsPoint> {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('GPS is unavailable in this browser context. Open the attendance page over HTTPS or localhost and retry.'));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      position => resolve({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }),
      error => reject(new Error(
        error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Allow location access in your browser and try again.'
          : error.code === error.TIMEOUT
            ? 'GPS could not determine your location in time. Move to an open area and retry.'
            : 'Could not get your current location. Check your device location settings and retry.',
      )),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

export default function MyAttendancePage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<MyAttendanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [gps, setGps] = useState<GpsPoint | null>(null);
  const [mode, setMode] = useState<'Office' | 'Field Visit'>('Office');
  const [clientOrganization, setClientOrganization] = useState('');
  const [visitPurpose, setVisitPurpose] = useState('');
  const [dailyReport, setDailyReport] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSnapshot(await peopleApi.getMyAttendance());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load today’s attendance.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview('');
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const captureGps = async () => {
    setGpsError('');
    setGps(null);
    try {
      setGps(await getCurrentLocation());
    } catch (cause) {
      setGpsError(cause instanceof Error ? cause.message : 'Unable to capture your location.');
    }
  };

  const handleCheckIn = async () => {
    setError('');
    if (mode === 'Field Visit' && !gps) {
      setError('Capture your current GPS location before checking in.');
      return;
    }
    if (mode === 'Field Visit') {
      if (!clientOrganization.trim() || !visitPurpose.trim() || !dailyReport.trim()) {
        setError('Complete the client/organization, visit purpose, and daily report for a field visit.');
        return;
      }
      if (!photo) {
        setError('Upload a field-visit photo before checking in.');
        return;
      }
      if (photo.size > 10 * 1024 * 1024) {
        setError('The field-visit photo must be 10 MB or smaller.');
        return;
      }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(photo.type)) {
        setError('The field-visit photo must be a PNG, JPG, or WebP image.');
        return;
      }
    }

    setBusy(true);
    try {
      const upload = mode === 'Field Visit' && photo
        ? await peopleApi.uploadFile(photo)
        : undefined;
      await peopleApi.checkInMyAttendance({
        mode,
        ...(mode === 'Field Visit' && gps
          ? { latitude: gps.latitude, longitude: gps.longitude }
          : {}),
        clientOrganization: mode === 'Field Visit' ? clientOrganization.trim() : '',
        visitPurpose: mode === 'Field Visit' ? visitPurpose.trim() : '',
        visitPhotoUrl: upload?.url,
        dailyReport: mode === 'Field Visit' ? dailyReport.trim() : '',
      });
      setGps(null);
      setPhoto(null);
      await loadAttendance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async () => {
    setError('');
    const fieldVisit = record?.attendanceMode === 'Field Visit';
    if (fieldVisit && !gps) {
      setError('Capture your current GPS location before checking out.');
      return;
    }
    setBusy(true);
    try {
      await peopleApi.checkOutMyAttendance(
        fieldVisit && gps ? gps : {},
      );
      setGps(null);
      await loadAttendance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check-out failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const record = snapshot?.record;
  const checkedIn = Boolean(record?.checkIn);
  const checkedOut = Boolean(record?.checkOut);
  const dateLabel = snapshot?.attendanceDate
    ? new Intl.DateTimeFormat('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(`${snapshot.attendanceDate}T12:00:00+05:30`))
    : '';

  return (
    <main className={embedded ? 'text-slate-900' : 'min-h-screen bg-[#f5f4ed] px-4 py-8 text-slate-900 sm:px-8'}>
      <div className="mx-auto max-w-5xl">
        {!embedded && (
          <Link
            to={user?.role === 'Member' ? '/access-pending' : '/people-management/workspace?view=attendance'}
            className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-emerald-800"
          >
            <ArrowLeft size={16} /> Back to workspace
          </Link>
        )}

        <header className="relative overflow-hidden rounded-[1.75rem] bg-[#173d34] px-6 py-7 text-white shadow-xl shadow-emerald-950/10 sm:px-9 sm:py-9">
          <div className="absolute -right-10 -top-20 h-64 w-64 rounded-full border border-white/10" />
          <div className="absolute -right-1 top-8 h-44 w-44 rounded-full border border-white/10" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-100">
                <ShieldCheck size={13} /> Hope Foundation · Daily log
              </div>
              <h1 className="font-serif text-4xl leading-none tracking-tight sm:text-5xl">Your attendance</h1>
              <p className="mt-3 max-w-lg text-sm leading-6 text-emerald-100/80">
                Office check-ins do not use GPS. Field visits capture your location with the client, purpose, photo, and daily report.
              </p>
            </div>
            <div className="min-w-48 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 backdrop-blur">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-100/70">Today · India time</p>
              <p className="mt-1 text-sm font-semibold">{dateLabel || 'Loading date…'}</p>
              {snapshot && <p className="mt-1 text-xs text-emerald-100/75">{snapshot.personName} · {snapshot.personType}</p>}
            </div>
          </div>
        </header>

        {error && (
          <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
            <span>{error}</span>
          </div>
        )}

        {!loading && snapshot && (snapshot.monthlySummary
          ? <MonthlyAttendanceSummary summary={snapshot.monthlySummary} />
          : <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The current-month summary is unavailable. Refresh after the attendance service has been updated.</p>
        )}

        {loading ? (
          <div role="status" className="mt-6 rounded-2xl border border-emerald-950/10 bg-white p-8 text-sm text-slate-500">
            Loading your attendance…
          </div>
        ) : snapshot ? (
          <div className="mt-6 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
            <section className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800/65">Daily time clock</p>
                  <h2 className="mt-1 font-serif text-2xl text-[#173d34]">
                    {checkedOut ? 'Day complete' : checkedIn ? 'You’re checked in' : 'Start your day'}
                  </h2>
                </div>
                <div className={`grid h-11 w-11 place-items-center rounded-full ${checkedOut ? 'bg-emerald-100 text-emerald-800' : 'bg-[#f3f1e7] text-[#173d34]'}`}>
                  {checkedOut ? <CheckCircle2 size={21} /> : <Clock3 size={21} />}
                </div>
              </div>

              {!snapshot.isWorkingDay && !checkedIn ? (
                <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="font-semibold text-amber-950">The attendance clock is closed today</p>
                  <p className="mt-1 text-sm text-amber-900/75">{snapshot.nonWorkingReason} is a non-working day.</p>
                </div>
              ) : !checkedIn ? (
                <div className="mt-6 space-y-5">
                  <div className="grid grid-cols-2 rounded-xl bg-[#f5f4ed] p-1">
                    {(['Office', 'Field Visit'] as const).map(option => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setMode(option);
                          if (option === 'Office') {
                            setGps(null);
                            setGpsError('');
                          }
                        }}
                        className={`rounded-lg px-3 py-2.5 text-sm font-bold transition ${mode === option ? 'bg-white text-[#173d34] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>

                  {mode === 'Field Visit' && (
                    <div className="space-y-4 rounded-xl border border-emerald-950/10 bg-[#fbfaf6] p-4">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#173d34]">
                        <Users size={16} /> Visit details
                      </div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Client / organization visited *
                        <input
                          value={clientOrganization}
                          onChange={event => setClientOrganization(event.target.value)}
                          maxLength={200}
                          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10"
                          placeholder="Organization or client name"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Purpose of visit *
                        <input
                          value={visitPurpose}
                          onChange={event => setVisitPurpose(event.target.value)}
                          maxLength={500}
                          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10"
                          placeholder="What was the visit for?"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Daily report *
                        <textarea
                          value={dailyReport}
                          onChange={event => setDailyReport(event.target.value)}
                          maxLength={4000}
                          rows={3}
                          className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10"
                          placeholder="Summarize activities and outcomes"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-emerald-900/25 bg-white p-3">
                        {photoPreview ? (
                          <img src={photoPreview} alt="Selected field visit" className="h-14 w-14 rounded-lg object-cover" />
                        ) : (
                          <span className="grid h-14 w-14 place-items-center rounded-lg bg-emerald-50 text-emerald-800"><Camera size={21} /></span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold text-slate-800">{photo?.name || 'Upload geo-tagged visit photo *'}</span>
                          <span className="mt-1 block text-[11px] text-slate-500">PNG, JPG, or WebP · up to 10 MB</span>
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          capture="environment"
                          className="sr-only"
                          onChange={event => setPhoto(event.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                  )}

                  {mode === 'Field Visit' && (
                    <LocationCapture gps={gps} gpsError={gpsError} onCapture={() => void captureGps()} />
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCheckIn()}
                    disabled={busy || !snapshot.isWorkingDay}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173d34] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#225346] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <MapPin size={17} /> {busy ? 'Recording check-in…' : 'Check in now'}
                  </button>
                </div>
              ) : !checkedOut ? (
                <div className="mt-6 space-y-5">
                  <div className="grid grid-cols-2 gap-3">
                    <TimeMark label="Checked in" value={formatTime(record?.checkIn)} />
                    <TimeMark label="Attendance status" value={record?.isLate ? 'Late · no pay penalty' : 'On time'} />
                  </div>
                  {record?.attendanceMode === 'Field Visit' && (
                    <LocationCapture gps={gps} gpsError={gpsError} onCapture={() => void captureGps()} />
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCheckOut()}
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173d34] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#225346] disabled:cursor-wait disabled:opacity-50"
                  >
                    <Navigation size={17} /> {busy ? 'Recording check-out…' : 'Check out now'}
                  </button>
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <TimeMark label="Checked in" value={formatTime(record?.checkIn)} />
                    <TimeMark label="Checked out" value={formatTime(record?.checkOut)} />
                    <TimeMark label="Hours worked" value={`${Number(record?.hoursWorked ?? 0).toFixed(2)} hours`} />
                    <TimeMark label="Day classification" value={record?.status || 'Recorded'} />
                  </div>
                  <p className="rounded-xl bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">
                    Days of 3 to under 8 hours count as a half-day; two half-days result in one day’s salary deduction. Sundays and national holidays are excluded.
                  </p>
                </div>
              )}
            </section>

            <aside className="space-y-5">
              <section className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800/65">
                  <FileText size={14} /> Today’s record
                </div>
                {!record ? (
                  <p className="mt-4 text-sm leading-6 text-slate-500">Your check-in, GPS points, and work details will appear here after you start.</p>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-serif text-xl text-[#173d34]">{record.attendanceMode || 'Office'}</span>
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-900">{record.status}</span>
                    </div>
                    {record.attendanceMode === 'Field Visit' && (
                      <div className="space-y-2 text-sm">
                        <LocationRow label="Check-in GPS" value={record.checkInLocation} url={locationUrl(record.checkInLatitude, record.checkInLongitude)} />
                        {record.checkOut && <LocationRow label="Check-out GPS" value={record.checkOutLocation} url={locationUrl(record.checkOutLatitude, record.checkOutLongitude)} />}
                      </div>
                    )}
                    {record.attendanceMode === 'Field Visit' && (
                      <div className="border-t border-slate-100 pt-4 text-sm">
                        <p className="font-semibold text-slate-800">{record.clientOrganization || 'Field visit'}</p>
                        {record.visitPurpose && <p className="mt-1 text-slate-600">{record.visitPurpose}</p>}
                        {record.dailyReport && <p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-slate-600">{record.dailyReport}</p>}
                        {record.visitPhotoUrl && user?.role === 'Member' && (
                          <p className="mt-3 text-xs text-slate-500">Visit photo attached for HR review.</p>
                        )}
                        {record.visitPhotoUrl && user?.role !== 'Member' && (
                          <a href={record.visitPhotoUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-emerald-800 underline">
                            <Camera size={14} /> View uploaded visit photo
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-[#d6d3c3] bg-[#eeede3] p-5 sm:p-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#365e50]">How hours are counted</p>
                <div className="mt-4 space-y-3">
                  <RuleLine range="10:00–10:15" detail="Check-in grace period" />
                  <RuleLine range="3–under 8 hrs" detail="Half-day attendance" />
                  <RuleLine range="8+ hours" detail="Full-day attendance" />
                </div>
                <p className="mt-4 border-t border-[#d6d3c3] pt-3 text-[11px] leading-5 text-slate-600">
                  Late check-ins are recorded as late; no separate lateness deduction is applied.
                </p>
              </section>
            </aside>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
            <p className="font-bold">No attendance profile found</p>
            <p className="mt-2 leading-6">{error || 'Ask HR to link your login email to your employee or intern profile.'}</p>
          </div>
        )}

        <footer className="mt-8 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck size={13} /> GPS is requested only for field visits.
        </footer>
      </div>
    </main>
  );
}

function MonthlyAttendanceSummary({ summary }: { summary: MyAttendanceSnapshot['monthlySummary'] }) {
  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${summary.month}-01T12:00:00+05:30`));
  const items = [
    { label: 'Present', value: summary.presentDays, detail: `${summary.lateDays} late check-ins`, color: 'text-emerald-800' },
    { label: 'On leave', value: summary.leaveDays, detail: 'Approved or recorded leave', color: 'text-amber-800' },
    { label: 'Marked absent', value: summary.absentDays, detail: 'Recorded by your team', color: 'text-rose-800' },
    { label: 'Half days', value: summary.halfDays, detail: 'Based on attendance records', color: 'text-sky-800' },
  ];

  return (
    <section aria-label="Current month attendance summary" className="mt-5 rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800/65">
            <CalendarDays size={14} /> Month to date
          </p>
          <h2 className="mt-1 font-serif text-xl text-[#173d34]">{monthLabel}</h2>
        </div>
        <div className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900">
          {summary.attendanceRate}% attendance
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map(item => (
          <div key={item.label} className="rounded-xl bg-[#f7f7f1] p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{item.label}</p>
            <p className={`mt-1 font-serif text-2xl ${item.color}`}>{item.value}</p>
            <p className="mt-1 text-[10px] text-slate-500">{item.detail}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">
        {summary.workingDaysElapsed} working days elapsed · {summary.unmarkedDays} not yet marked. Sundays and national holidays are excluded.
      </p>
    </section>
  );
}

function LocationCapture({ gps, gpsError, onCapture }: { gps: GpsPoint | null; gpsError: string; onCapture: () => void }) {
  return (
    <div className="rounded-xl border border-emerald-950/10 bg-[#fbfaf6] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-[#173d34]"><MapPin size={16} /> Current GPS location</p>
          <p className="mt-1 text-xs text-slate-500">
            {gps ? `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}` : 'Capture your location for this attendance action.'}
          </p>
        </div>
        <button type="button" onClick={onCapture} className="rounded-lg border border-emerald-900/20 bg-white px-3 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-50">
          {gps ? 'Refresh GPS' : 'Capture GPS'}
        </button>
      </div>
      {gpsError && <p role="alert" className="mt-2 text-xs text-rose-700">{gpsError}</p>}
    </div>
  );
}

function TimeMark({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f5f4ed] p-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-[#173d34]">{value}</p>
    </div>
  );
}

function LocationRow({ label, value, url }: { label: string; value?: string; url?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-xs text-slate-500">{label}</span>
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className="max-w-[65%] text-right text-xs font-semibold text-emerald-800 underline underline-offset-2">
          {value || 'View map'}
        </a>
      ) : <span className="text-xs text-slate-400">{value || '—'}</span>}
    </div>
  );
}

function RuleLine({ range, detail }: { range: string; detail: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="rounded-md bg-white/75 px-2 py-1 text-[11px] font-bold text-[#173d34]">{range}</span>
      <span className="text-right text-xs text-slate-600">{detail}</span>
    </div>
  );
}
