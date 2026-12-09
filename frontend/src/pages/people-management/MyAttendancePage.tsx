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
  const [showDailyAttendance, setShowDailyAttendance] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [gps, setGps] = useState<GpsPoint | null>(null);
  const [mode, setMode] = useState<'Office' | 'Field Visit' | 'Hybrid'>('Office');
  const [hybridShiftType, setHybridShiftType] = useState<'Office' | 'Field Visit'>('Office');
  const [clientOrganization, setClientOrganization] = useState('');
  const [visitPurpose, setVisitPurpose] = useState('');
  const [dailyReport, setDailyReport] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const selectedMode = mode === 'Hybrid' ? hybridShiftType : mode;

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
    const includesFieldVisit = selectedMode === 'Field Visit';
    if (includesFieldVisit && !gps) {
      setError('Capture your current GPS location before checking in for a field visit.');
      return;
    }
    if (includesFieldVisit) {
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
      const upload = includesFieldVisit && photo
        ? await peopleApi.uploadFile(photo)
        : undefined;
      await peopleApi.checkInMyAttendance({
        mode: selectedMode,
        ...(includesFieldVisit && gps ? gps : {}),
        clientOrganization: includesFieldVisit ? clientOrganization.trim() : '',
        visitPurpose: includesFieldVisit ? visitPurpose.trim() : '',
        visitPhotoUrl: upload?.url,
        dailyReport: includesFieldVisit ? dailyReport.trim() : '',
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

  const handleStartFieldVisit = async () => {
    setError('');
    if (!gps) {
      setError('Capture your current GPS location before starting a field visit.');
      return;
    }
    if (!clientOrganization.trim() || !visitPurpose.trim() || !dailyReport.trim()) {
      setError('Complete the client/organization, visit purpose, and visit report before starting.');
      return;
    }
    if (!photo) {
      setError('Upload a field-visit photo before starting.');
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

    setBusy(true);
    try {
      const upload = await peopleApi.uploadFile(photo);
      await peopleApi.startMyAttendanceFieldVisit({
        latitude: gps.latitude,
        longitude: gps.longitude,
        clientOrganization: clientOrganization.trim(),
        visitPurpose: visitPurpose.trim(),
        visitPhotoUrl: upload.url,
        dailyReport: dailyReport.trim(),
      });
      setGps(null);
      setPhoto(null);
      setClientOrganization('');
      setVisitPurpose('');
      setDailyReport('');
      await loadAttendance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the field visit.');
    } finally {
      setBusy(false);
    }
  };

  const handleEndFieldVisit = async () => {
    setError('');
    if (!gps) {
      setError('Capture your current GPS location before ending the field visit.');
      return;
    }
    setBusy(true);
    try {
      await peopleApi.endMyAttendanceFieldVisit(gps);
      setGps(null);
      await loadAttendance();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not end the field visit.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async () => {
    setError('');
    const fieldVisit = record?.attendanceMode === 'Field Visit';
    const requiresGps = fieldVisit;
    if (requiresGps && !gps) {
      setError('Capture your current GPS location before checking out.');
      return;
    }
    setBusy(true);
    try {
      await peopleApi.checkOutMyAttendance(
        {
          ...(requiresGps && gps ? gps : {}),
        },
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
  const fieldVisits = record?.fieldVisits ?? [];
  const activeFieldVisit = fieldVisits.find(visit => !visit.endedAt);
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
              <h1 className="font-serif text-4xl leading-none tracking-tight sm:text-5xl">
                {showDailyAttendance ? 'Attendance history' : 'Your attendance'}
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-6 text-emerald-100/80">
                {showDailyAttendance
                  ? 'Your date-by-date attendance records for this month.'
                    : 'Office shifts use simple check-in and check-out. Field shifts capture GPS and record the client, purpose, photo, and daily report.'}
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
          ? showDailyAttendance
            ? <DailyAttendanceHistory summary={snapshot.monthlySummary} onBack={() => setShowDailyAttendance(false)} />
            : <MonthlyAttendanceSummary summary={snapshot.monthlySummary} onViewDailyAttendance={() => setShowDailyAttendance(true)} />
          : <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The current-month summary is unavailable. Refresh after the attendance service has been updated.</p>
        )}

        {loading ? (
          <div role="status" className="mt-6 rounded-2xl border border-emerald-950/10 bg-white p-8 text-sm text-slate-500">
            Loading your attendance…
          </div>
        ) : snapshot ? (
          showDailyAttendance ? null : (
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
                  <div className="grid grid-cols-3 rounded-xl bg-[#f5f4ed] p-1">
                    {(['Office', 'Field Visit', 'Hybrid'] as const).map(option => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setMode(option);
                          if ((option === 'Hybrid' ? hybridShiftType : option) === 'Office') {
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

                  {mode === 'Hybrid' && (
                    <div className="space-y-3 rounded-xl border border-emerald-950/10 bg-[#fbfaf6] p-4">
                      <div>
                        <p className="text-sm font-bold text-[#173d34]">Choose your shift location</p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Select one option for today. This determines which check-in and check-out steps you use.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Hybrid shift location">
                        {(['Office', 'Field Visit'] as const).map(shift => (
                          <button
                            key={shift}
                            type="button"
                            aria-pressed={hybridShiftType === shift}
                            onClick={() => {
                              setHybridShiftType(shift);
                              if (shift === 'Office') {
                                setGps(null);
                                setGpsError('');
                              }
                            }}
                            className={`rounded-lg border px-3 py-2.5 text-sm font-bold transition ${
                              hybridShiftType === shift
                                ? 'border-[#173d34] bg-white text-[#173d34] shadow-sm'
                                : 'border-slate-200 bg-white/60 text-slate-500 hover:border-emerald-800/40 hover:text-slate-800'
                            }`}
                          >
                            {shift === 'Office' ? 'Office shift' : 'Field shift'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedMode === 'Field Visit' && (
                    <FieldVisitDetailsForm
                      clientOrganization={clientOrganization}
                      setClientOrganization={setClientOrganization}
                      visitPurpose={visitPurpose}
                      setVisitPurpose={setVisitPurpose}
                      dailyReport={dailyReport}
                      setDailyReport={setDailyReport}
                      photo={photo}
                      setPhoto={setPhoto}
                      photoPreview={photoPreview}
                    />
                  )}
                  {selectedMode === 'Field Visit' && <LocationCapture gps={gps} gpsError={gpsError} onCapture={() => void captureGps()} />}
                  <button
                    type="button"
                    onClick={() => void handleCheckIn()}
                    disabled={busy || !snapshot.isWorkingDay}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173d34] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#225346] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Clock3 size={17} /> {busy ? 'Recording check-in…' : 'Check in now'}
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
                  {record?.attendanceMode === 'Hybrid' && (
                    <section className="space-y-4 rounded-xl border border-emerald-950/10 bg-[#fbfaf6] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="flex items-center gap-2 text-sm font-bold text-[#173d34]"><Users size={16} /> Hybrid field visits</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {activeFieldVisit ? 'Field visit in progress' : `${fieldVisits.length} visit${fieldVisits.length === 1 ? '' : 's'} recorded`}
                          </p>
                        </div>
                        {fieldVisits.length > 0 && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
                            {fieldVisits.length}
                          </span>
                        )}
                      </div>
                      {fieldVisits.map((visit, index) => (
                        <div key={visit.id} className="rounded-lg bg-white p-3 text-xs text-slate-600">
                          <p className="font-semibold text-slate-800">
                            Visit {index + 1}: {visit.clientOrganization} · {formatTime(visit.startedAt)}–{formatTime(visit.endedAt)}
                          </p>
                          <p className="mt-1">{visit.endedAt ? 'Completed' : 'In progress'} · {visit.visitPurpose}</p>
                        </div>
                      ))}
                      {activeFieldVisit ? (
                        <>
                          <LocationCapture gps={gps} gpsError={gpsError} onCapture={() => void captureGps()} />
                          <button
                            type="button"
                            onClick={() => void handleEndFieldVisit()}
                            disabled={busy}
                            className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-900/20 bg-white px-4 py-3 text-sm font-bold text-[#173d34] transition hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-50"
                          >
                            <MapPin size={16} /> {busy ? 'Recording field return…' : 'End field visit'}
                          </button>
                        </>
                      ) : (
                        <>
                          <FieldVisitDetailsForm
                            clientOrganization={clientOrganization}
                            setClientOrganization={setClientOrganization}
                            visitPurpose={visitPurpose}
                            setVisitPurpose={setVisitPurpose}
                            dailyReport={dailyReport}
                            setDailyReport={setDailyReport}
                            photo={photo}
                            setPhoto={setPhoto}
                            photoPreview={photoPreview}
                          />
                          <LocationCapture gps={gps} gpsError={gpsError} onCapture={() => void captureGps()} />
                          <button
                            type="button"
                            onClick={() => void handleStartFieldVisit()}
                            disabled={busy}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173d34] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#225346] disabled:cursor-wait disabled:opacity-50"
                          >
                            <MapPin size={16} /> {busy ? 'Recording field departure…' : 'Start field visit'}
                          </button>
                        </>
                      )}
                    </section>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCheckOut()}
                    disabled={busy || Boolean(activeFieldVisit)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#173d34] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#225346] disabled:cursor-wait disabled:opacity-50"
                  >
                    <Navigation size={17} />
                    {busy ? 'Recording check-out…' : activeFieldVisit ? 'End your field visit before checkout' : 'Check out now'}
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
                  <p className="mt-4 text-sm leading-6 text-slate-500">Your check-in and work details will appear here after you start.</p>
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
                        {record.visitPhotoUrl && user?.role !== 'HR' && (
                          <p className="mt-3 text-xs text-slate-500">Visit photo attached for HR review.</p>
                        )}
                        {record.visitPhotoUrl && user?.role === 'HR' && (
                          <a href={record.visitPhotoUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-emerald-800 underline">
                            <Camera size={14} /> View uploaded visit photo
                          </a>
                        )}
                      </div>
                    )}
                    {record.attendanceMode === 'Hybrid' && (
                      <div className="border-t border-slate-100 pt-4 text-sm">
                        {checkedOut && (
                          <p className="mb-3 text-xs font-semibold text-emerald-800">
                            Office {Number(record.officeHours ?? 0).toFixed(2)}h · Field {Number(record.fieldHours ?? 0).toFixed(2)}h
                          </p>
                        )}
                        {fieldVisits.length === 0 ? (
                          <p className="text-xs text-slate-500">No field visits recorded.</p>
                        ) : (
                          <div className="space-y-4">
                            {fieldVisits.map((visit, index) => (
                              <div key={visit.id} className="border-t border-slate-100 pt-3 first:border-0 first:pt-0">
                                <p className="font-semibold text-slate-800">
                                  Visit {index + 1} · {visit.clientOrganization}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {formatTime(visit.startedAt)}–{visit.endedAt ? formatTime(visit.endedAt) : 'In progress'}
                                </p>
                                <p className="mt-1 text-xs text-slate-600">{visit.visitPurpose}</p>
                                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                                  <a href={locationUrl(visit.startLatitude, visit.startLongitude)} target="_blank" rel="noreferrer" className="font-semibold text-emerald-800 underline">Departure location</a>
                                  {visit.endLatitude != null && visit.endLongitude != null && (
                                    <a href={locationUrl(visit.endLatitude, visit.endLongitude)} target="_blank" rel="noreferrer" className="font-semibold text-emerald-800 underline">Return location</a>
                                  )}
                                  {user?.role === 'HR' && (
                                    <a href={visit.visitPhotoUrl} target="_blank" rel="noreferrer" className="font-semibold text-emerald-800 underline">View photo</a>
                                  )}
                                </div>
                                {visit.dailyReport && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{visit.dailyReport}</p>}
                              </div>
                            ))}
                          </div>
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
          )
        ) : (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
            <p className="font-bold">No attendance profile found</p>
            <p className="mt-2 leading-6">{error || 'Ask HR to link your login email to your employee or intern profile.'}</p>
          </div>
        )}

        <footer className="mt-8 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck size={13} /> GPS is recorded only for field shifts.
        </footer>
      </div>
    </main>
  );
}

interface FieldVisitDetailsFormProps {
  clientOrganization: string;
  setClientOrganization: (value: string) => void;
  visitPurpose: string;
  setVisitPurpose: (value: string) => void;
  dailyReport: string;
  setDailyReport: (value: string) => void;
  photo: File | null;
  setPhoto: (value: File | null) => void;
  photoPreview: string;
}

function FieldVisitDetailsForm({
  clientOrganization,
  setClientOrganization,
  visitPurpose,
  setVisitPurpose,
  dailyReport,
  setDailyReport,
  photo,
  setPhoto,
  photoPreview,
}: FieldVisitDetailsFormProps) {
  return (
    <div className="space-y-4 rounded-xl border border-emerald-950/10 bg-[#fbfaf6] p-4">
      <div className="flex items-center gap-2 text-sm font-bold text-[#173d34]">
        <Users size={16} /> Field visit details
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
        Visit report *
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
          <span className="block text-xs font-bold text-slate-800">{photo?.name || 'Upload visit photo *'}</span>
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
  );
}

function MonthlyAttendanceSummary({
  summary,
  onViewDailyAttendance,
}: {
  summary: MyAttendanceSnapshot['monthlySummary'];
  onViewDailyAttendance: () => void;
}) {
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
      <div className="mt-4">
        <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Leave taken by type
        </h3>
        {summary.leaveDaysByType.length > 0 ? (
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {summary.leaveDaysByType.map(item => (
              <div key={item.leaveType} className="rounded-xl border border-amber-900/10 bg-amber-50/60 p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-amber-900/70">
                  {item.leaveType}
                </p>
                <p className="mt-1 font-serif text-2xl text-amber-800">{item.days}</p>
                <p className="mt-1 text-[10px] text-slate-500">
                  {item.days === 1 ? 'approved day' : 'approved days'} this month
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 rounded-xl bg-[#f7f7f1] px-3.5 py-3 text-xs text-slate-500">
            No approved leave days this month.
          </p>
        )}
        <div className="mt-3 rounded-xl border border-sky-900/10 bg-sky-50/60 p-3.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-900/70">
            Attendance not marked · not leave
          </p>
          <p className="mt-1 font-serif text-2xl text-sky-800">{summary.unmarkedDays}</p>
          <p className="mt-1 text-[10px] text-slate-500">
            Finalized absences may affect payroll separately.
          </p>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-slate-500">
        {summary.workingDaysElapsed} working days elapsed. Sundays and national holidays are excluded.
      </p>
      <button
        type="button"
        onClick={onViewDailyAttendance}
        className="mt-4 inline-flex items-center gap-2 rounded-lg border border-emerald-900/20 bg-white px-3 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-50"
      >
        <CalendarDays size={14} /> View day-by-day attendance
      </button>
    </section>
  );
}

function DailyAttendanceHistory({
  summary,
  onBack,
}: {
  summary: MyAttendanceSnapshot['monthlySummary'];
  onBack: () => void;
}) {
  const dailyAttendance = Array.isArray(summary.dailyAttendance) ? summary.dailyAttendance : null;
  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${summary.month}-01T12:00:00+05:30`));

  return (
    <section aria-label="Daily attendance history" className="mt-5 rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800/65">
            <CalendarDays size={14} /> Daily attendance
          </p>
          <h2 className="mt-1 font-serif text-xl text-[#173d34]">{monthLabel}</h2>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-emerald-900/20 bg-white px-3 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-50"
        >
          Back to attendance dashboard
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-500">Each date shows its recorded attendance status. “Not marked” means no attendance or approved leave is recorded for that date.</p>
      {dailyAttendance === null ? (
        <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          The attendance service did not return daily records. Refresh after the service has been updated.
        </p>
      ) : (
        <div className="mt-4 max-h-[60vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Shift</th>
                <th className="px-3 py-2">Check-in</th>
                <th className="px-3 py-2">Check-out</th>
                <th className="px-3 py-2">Hours</th>
              </tr>
            </thead>
            <tbody>
              {dailyAttendance.map(day => (
                <tr key={day.date} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-3 font-semibold text-slate-700">
                    {new Intl.DateTimeFormat('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      timeZone: 'Asia/Kolkata',
                    }).format(new Date(`${day.date}T12:00:00+05:30`))}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 font-semibold ${
                      day.status === 'Present' ? 'bg-emerald-100 text-emerald-800'
                        : day.status === 'Late' ? 'bg-amber-100 text-amber-800'
                          : day.status === 'Half Day' ? 'bg-sky-100 text-sky-800'
                            : day.status === 'Leave' ? 'bg-violet-100 text-violet-800'
                              : day.status === 'Absent' ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-600'
                    }`}>
                      {day.status}
                    </span>
                    {day.nonWorkingReason && <span className="ml-2 text-slate-500">{day.nonWorkingReason}</span>}
                  </td>
                  <td className="px-3 py-3 text-slate-600">{day.attendanceMode || '—'}</td>
                  <td className="px-3 py-3 text-slate-600">{formatTime(day.checkIn)}</td>
                  <td className="px-3 py-3 text-slate-600">{formatTime(day.checkOut)}</td>
                  <td className="px-3 py-3 text-slate-600">{day.hoursWorked == null || !day.checkOut ? '—' : `${Number(day.hoursWorked).toFixed(2)}h`}</td>
                </tr>
              ))}
              {dailyAttendance.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">No attendance dates to show for this month.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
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
