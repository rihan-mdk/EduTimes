import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { useToast } from '../components/Toast';
import { exportTimetableToWord } from '../utils/wordExport';
import { 
  Calendar as CalendarIcon, 
  Clock, 
  MapPin, 
  Loader2, 
  CheckCircle2, 
  Coffee, 
  Utensils,
  FileSpreadsheet,
  FileText
} from 'lucide-react';
import FacultyPreferenceSheet from '../components/FacultyPreferenceSheet';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PERIOD_TIMES = {
  1: { start: '09:00:00', end: '09:55:00', label: '09:00 - 09:55' },
  2: { start: '09:55:00', end: '10:50:00', label: '09:55 - 10:50' },
  3: { start: '11:10:00', end: '12:05:00', label: '11:10 - 12:05' },
  4: { start: '12:05:00', end: '13:00:00', label: '12:05 - 13:00' },
  5: { start: '13:50:00', end: '14:40:00', label: '13:50 - 14:40' },
  6: { start: '14:40:00', end: '15:30:00', label: '14:40 - 15:30' },
  7: { start: '15:30:00', end: '16:15:00', label: '15:30 - 16:15' },
};

const MERGED_PERIOD_TIMES = {
  '1_2': '09:00 - 10:50',
  '3_4': '11:10 - 13:00',
  '5_6': '13:50 - 15:30',
  '6_7': '14:40 - 16:15',
  '5_7': '13:50 - 16:15',
};

function computeLabMerges(getLabEntryAt) {
  const mergeMap = new Map();
  const skipPeriods = new Set();

  const sameLab = (e1, e2) => {
    if (!e1 || !e2) return false;
    const id1 = e1.subject_id || e1.id;
    const id2 = e2.subject_id || e2.id;
    if (id1 && id2 && String(id1) === String(id2)) return true;
    return Boolean(e1.subject_code && e1.subject_code === e2.subject_code);
  };

  const e1 = getLabEntryAt(1);
  const e2 = getLabEntryAt(2);
  if (sameLab(e1, e2)) {
    mergeMap.set(1, { span: 2, timeRange: MERGED_PERIOD_TIMES['1_2'] });
    skipPeriods.add(2);
  }

  const e3 = getLabEntryAt(3);
  const e4 = getLabEntryAt(4);
  if (sameLab(e3, e4)) {
    mergeMap.set(3, { span: 2, timeRange: MERGED_PERIOD_TIMES['3_4'] });
    skipPeriods.add(4);
  }

  const e5 = getLabEntryAt(5);
  const e6 = getLabEntryAt(6);
  const e7 = getLabEntryAt(7);

  if (sameLab(e5, e6) && sameLab(e6, e7)) {
    mergeMap.set(5, { span: 3, timeRange: MERGED_PERIOD_TIMES['5_7'] });
    skipPeriods.add(6);
    skipPeriods.add(7);
  } else if (sameLab(e5, e6)) {
    mergeMap.set(5, { span: 2, timeRange: MERGED_PERIOD_TIMES['5_6'] });
    skipPeriods.add(6);
  } else if (sameLab(e6, e7)) {
    mergeMap.set(6, { span: 2, timeRange: MERGED_PERIOD_TIMES['6_7'] });
    skipPeriods.add(7);
  }

  return { mergeMap, skipPeriods };
}

export default function FacultyDashboard() {
  const { user } = useAuth();
  const { addToast } = useToast();

  // Strictly the logged-in faculty's own entries (used for Current Ongoing Class & Next Class)
  const [myTimetableEntries, setMyTimetableEntries] = useState([]);
  // Full semester timetable entries (displays all subjects for the selected semester)
  const [semesterTimetableEntries, setSemesterTimetableEntries] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [calendarDates, setCalendarDates] = useState([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-27');

  const [loading, setLoading] = useState(true);
  const [gridLoading, setGridLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('schedule'); // 'schedule' | 'preferences'

  // Current real-time clock & day calculation
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Initial load: faculty's own schedule + department semesters, subjects & calendar
  useEffect(() => {
    const init = async () => {
      if (!user?.id) return;
      setLoading(true);
      try {
        const deptParams = user.department_id ? { department_id: user.department_id } : {};
        const [myEntries, semRes, subRes, calRes] = await Promise.all([
          api.getTimetable({ faculty_id: user.id }),
          api.getSemesters(deptParams).catch(() => []),
          api.getSubjects(deptParams).catch(() => []),
          api.getCalendar().catch(() => []),
        ]);
        setMyTimetableEntries(myEntries || []);
        const deptSems = Array.isArray(semRes) ? semRes : [];
        setSemesters(deptSems);
        setSubjects(Array.isArray(subRes) ? subRes : []);
        setCalendarDates(Array.isArray(calRes) ? calRes : []);

        if (deptSems.length > 0) {
          const taughtSemId = (myEntries || [])[0]?.semester_id;
          const preferredSem = taughtSemId
            ? deptSems.find(s => String(s.id) === String(taughtSemId))
            : null;
          const initialSem = preferredSem || deptSems[0];
          setSelectedSemesterId(initialSem.id);
          setAcademicYear(initialSem.academic_year || '2026-27');
        }
      } catch (err) {
        addToast(err.message || 'Failed to load faculty dashboard', 'error');
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [user?.id, user?.department_id]);

  // Fetch full semester timetable whenever selected semester changes
  useEffect(() => {
    const fetchSemesterTimetable = async () => {
      if (!selectedSemesterId) {
        setSemesterTimetableEntries([]);
        return;
      }
      setGridLoading(true);
      try {
        const params = {
          semester_id: selectedSemesterId,
          academic_year: academicYear,
        };
        if (user?.department_id) {
          params.department_id = user.department_id;
        }
        const entries = await api.getTimetable(params);
        setSemesterTimetableEntries(entries || []);
      } catch (err) {
        addToast(err.message || 'Failed to fetch semester timetable', 'error');
      } finally {
        setGridLoading(false);
      }
    };
    fetchSemesterTimetable();
  }, [selectedSemesterId, academicYear, user?.department_id]);

  // Today's Day Name
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const todayDayName = dayNames[currentTime.getDay()];
  const formattedTodayDate = currentTime.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  // Filter today's classes STRICTLY from myTimetableEntries (only logged-in faculty's subjects)
  const todayClasses = myTimetableEntries
    .filter((e) => e.day === todayDayName)
    .sort((a, b) => a.period_number - b.period_number);

  const timeToMinutes = (timeStr) => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
  };

  const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();

  // Find Current & Next Class (strictly faculty's own classes)
  let currentClass = null;
  let nextClass = null;

  for (const entry of todayClasses) {
    const periodInfo = PERIOD_TIMES[entry.period_number];
    if (periodInfo) {
      const startMin = timeToMinutes(periodInfo.start);
      const endMin = timeToMinutes(periodInfo.end);

      if (currentMinutes >= startMin && currentMinutes <= endMin) {
        currentClass = entry;
      } else if (currentMinutes < startMin && !nextClass) {
        nextClass = entry;
      }
    }
  }

  const currentSemester = semesters.find(s => String(s.id) === String(selectedSemesterId));

  const wefDate = useMemo(() => {
    if (!calendarDates || calendarDates.length === 0) return '01.09.2026';
    const workingDays = [...calendarDates]
      .filter(c => c.type === 'working' && c.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (workingDays.length === 0) return '01.09.2026';
    const firstDate = workingDays[0].date;
    const parts = firstDate.split('-');
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
    return firstDate;
  }, [calendarDates]);

  // Build Grid Map for Full Semester Timetable: Key `day_period` -> Array of entries
  const gridMap = new Map();
  semesterTimetableEntries.forEach((entry) => {
    const key = `${entry.day}_${entry.period_number}`;
    if (!gridMap.has(key)) gridMap.set(key, []);
    gridMap.get(key).push(entry);
  });

  const handleExportWord = () => {
    if (!currentSemester || semesterTimetableEntries.length === 0) {
      addToast('No timetable entries available to export for this semester.', 'warning');
      return;
    }
    try {
      exportTimetableToWord({
        currentSemester,
        departmentName: user?.department_name || semesterTimetableEntries[0]?.department_name,
        departmentCode: user?.department_code || semesterTimetableEntries[0]?.department_code,
        academicYear,
        wefDate,
        timetableEntries: semesterTimetableEntries,
        subjects,
      });
      addToast('Timetable exported as Word document successfully!', 'success');
    } catch (err) {
      addToast('Failed to export Word document: ' + err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('schedule')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'schedule'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <CalendarIcon className="w-4 h-4" />
          <span>Timetable</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('preferences')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'preferences'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Course Preferences & Allotment</span>
        </button>
      </div>

      {activeTab === 'preferences' ? (
        <FacultyPreferenceSheet />
      ) : (
        <>
          {/* Top Banner: Today's Status & Next/Current Class Highlight (Strictly Faculty's Own Subjects) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Welcome & Date Card */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-orange-500 uppercase tracking-wider">Faculty Portal</div>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-1">Hello, {user?.name}</h2>
                <div className="flex items-center gap-2 text-xs text-slate-500 mt-2 font-medium">
                  <CalendarIcon className="w-4 h-4 text-slate-400" />
                  <span>{formattedTodayDate}</span>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Total Assigned Classes:</span>
                <strong className="text-slate-900 font-bold">{myTimetableEntries.length} hrs / week</strong>
              </div>
            </div>

            {/* Current Class Card */}
            <div className={`p-5 rounded-xl border shadow-sm transition-all ${
              currentClass 
                ? 'bg-orange-50 border-orange-300 text-orange-950 ring-2 ring-orange-500/20' 
                : 'bg-white border-slate-200 text-slate-800'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-orange-700 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                  Current Ongoing Class
                </span>
                {currentClass && (
                  <span className="text-xs font-mono bg-orange-200 text-orange-900 px-2 py-0.5 rounded font-bold">
                    Period {currentClass.period_number}
                  </span>
                )}
              </div>

              {currentClass ? (
                <div className="mt-3 space-y-1.5">
                  <div className="font-mono font-bold text-lg text-orange-900">{currentClass.subject_code}</div>
                  <div className="text-sm font-semibold text-orange-950">{currentClass.subject_name}</div>
                  <div className="flex items-center gap-3 text-xs text-orange-800 pt-1 font-medium">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> Room {currentClass.class_room} (Semester {currentClass.semester_number})
                    </span>
                    <span className="flex items-center gap-1 font-mono">
                      <Clock className="w-3.5 h-3.5" /> {PERIOD_TIMES[currentClass.period_number]?.label}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-col items-center justify-center py-3 text-slate-400 text-xs">
                  <CheckCircle2 className="w-6 h-6 text-slate-300 mb-1" />
                  <span>No class in session right now.</span>
                </div>
              )}
            </div>

            {/* Next Upcoming Class Card */}
            <div className={`p-5 rounded-xl border shadow-sm transition-all ${
              nextClass 
                ? 'bg-blue-50 border-blue-200 text-blue-950' 
                : 'bg-white border-slate-200 text-slate-800'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Next Scheduled Class Today
                </span>
                {nextClass && (
                  <span className="text-xs font-mono bg-blue-200 text-blue-900 px-2 py-0.5 rounded font-bold">
                    Period {nextClass.period_number}
                  </span>
                )}
              </div>

              {nextClass ? (
                <div className="mt-3 space-y-1.5">
                  <div className="font-mono font-bold text-lg text-blue-900">{nextClass.subject_code}</div>
                  <div className="text-sm font-semibold text-blue-950">{nextClass.subject_name}</div>
                  <div className="flex items-center gap-3 text-xs text-blue-800 pt-1 font-medium">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> Room {nextClass.class_room} (Semester {nextClass.semester_number})
                    </span>
                    <span className="flex items-center gap-1 font-mono">
                      <Clock className="w-3.5 h-3.5" /> {PERIOD_TIMES[nextClass.period_number]?.label}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-col items-center justify-center py-3 text-slate-400 text-xs">
                  <CheckCircle2 className="w-6 h-6 text-slate-300 mb-1" />
                  <span>No more classes scheduled for today!</span>
                </div>
              )}
            </div>
          </div>

          {/* Full Semester Timetable Grid (Displays All Subjects) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-6 overflow-hidden space-y-4">
            {/* Controls Bar: Semester Switcher + Word Export */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {user?.department_name || user?.department_code || 'Department'} — Semester Weekly Timetable
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Viewing all scheduled subjects. Your assigned classes are highlighted.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Semester Switcher */}
                <div className="flex items-center p-1 bg-slate-100 rounded-xl gap-1 overflow-x-auto">
                  {semesters.length === 0 ? (
                    <span className="text-xs text-slate-400 italic px-3 py-1.5">No semesters configured</span>
                  ) : (
                    semesters.map((s) => {
                      const isActive = String(selectedSemesterId) === String(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setSelectedSemesterId(s.id);
                            setAcademicYear(s.academic_year || '2026-27');
                          }}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            isActive
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Semester {s.number}
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Word Export Button */}
                <button
                  type="button"
                  onClick={handleExportWord}
                  disabled={semesterTimetableEntries.length === 0 || !currentSemester}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl shadow-xs transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                  title="Export Timetable as Word Document (.doc)"
                >
                  <FileText className="w-3.5 h-3.5 text-orange-600" />
                  <span>Export Word (.doc)</span>
                </button>
              </div>
            </div>

            {currentSemester && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 bg-slate-50 px-3.5 py-2 rounded-lg border border-slate-200/80">
                <div className="flex flex-wrap items-center gap-4">
                  <span>Room: <strong className="text-slate-800">{currentSemester.class_room || 'Not set'}</strong></span>
                  <span>Academic Year: <strong className="text-slate-800">{academicYear}</strong></span>
                  {currentSemester.class_advisor && (
                    <span>Class Advisor: <strong className="text-slate-800">{currentSemester.class_advisor}</strong></span>
                  )}
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  Your Code: <strong className="text-slate-900">{user?.faculty_code}</strong>
                </div>
              </div>
            )}

            {!loading && !gridLoading && currentSemester && semesterTimetableEntries.length === 0 && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                No classes have been scheduled for Semester {currentSemester.number} yet. Select another semester above or contact your department admin.
              </div>
            )}

            {loading || gridLoading ? (
              <div className="flex flex-col items-center justify-center py-16">
                <Loader2 className="w-8 h-8 text-orange-500 animate-spin mb-2" />
                <p className="text-sm text-slate-500">Loading timetable...</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left table-fixed min-w-[900px]">
                  <colgroup>
                    <col className="w-[8%]" />
                    <col className="w-[11.8%]" />
                    <col className="w-[11.8%]" />
                    <col className="w-[4.7%]" />
                    <col className="w-[11.8%]" />
                    <col className="w-[11.8%]" />
                    <col className="w-[4.7%]" />
                    <col className="w-[11.8%]" />
                    <col className="w-[11.8%]" />
                    <col className="w-[11.8%]" />
                  </colgroup>

                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200/90 text-slate-700 divide-x divide-slate-200/60">
                      <th className="py-2.5 px-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100/60" scope="col">
                        DAY / TIME
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 1</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[1].label}</span>
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 2</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[2].label}</span>
                      </th>
                      <th className="py-2 px-0.5 text-center bg-amber-50/60 border-x border-amber-100" scope="col">
                        <div className="flex flex-col items-center justify-center">
                          <Coffee className="w-3 h-3 text-amber-600" />
                          <span className="text-[9.5px] font-bold text-amber-800 uppercase tracking-tighter mt-0.5">Tea</span>
                          <span className="text-[8.5px] font-medium text-amber-600/80">10:50-11:10</span>
                        </div>
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 3</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[3].label}</span>
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 4</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[4].label}</span>
                      </th>
                      <th className="py-2 px-0.5 text-center bg-orange-50/60 border-x border-orange-100" scope="col">
                        <div className="flex flex-col items-center justify-center">
                          <Utensils className="w-3 h-3 text-orange-500" />
                          <span className="text-[9.5px] font-bold text-orange-800 uppercase tracking-tighter mt-0.5">Lunch</span>
                          <span className="text-[8.5px] font-medium text-orange-600/80">13:00-13:50</span>
                        </div>
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 5</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[5].label}</span>
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 6</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[6].label}</span>
                      </th>
                      <th className="py-2 px-1 text-center" scope="col">
                        <span className="block text-xs font-bold text-slate-800 tracking-tight">PERIOD 7</span>
                        <span className="block text-[10px] font-normal text-slate-400 font-mono mt-0.5">{PERIOD_TIMES[7].label}</span>
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {DAYS.map((day) => {
                      const isToday = day === todayDayName;

                      const getMergeableSlot = (p) => {
                        const es = gridMap.get(`${day}_${p}`) || [];
                        if (es.length !== 1) return null;
                        const e = es[0];
                        const sub = subjects.find(s => String(s.id) === String(e.subject_id));
                        const isLab = Boolean(e.is_lab || e.session_type === 'lab' || sub?.is_lab);
                        const isBlock = Boolean((sub && (Number(sub.block_session_count) > 0 || Number(sub.block_session_hours) > 1)) || e.session_type === 'block');
                        if (isLab || isBlock) return { ...e, is_lab: isLab, is_block: isBlock };
                        return null;
                      };
                      const { mergeMap, skipPeriods } = computeLabMerges(getMergeableSlot);

                      const renderPeriodTd = (p) => {
                        if (skipPeriods.has(p)) return null;
                        const mergeInfo = mergeMap.get(p);
                        const entries = gridMap.get(`${day}_${p}`) || [];
                        return (
                          <td key={p} colSpan={mergeInfo ? mergeInfo.span : 1} className="p-1 align-top">
                            <TimetableSlotCell
                              entries={entries}
                              span={mergeInfo ? mergeInfo.span : 1}
                              timeRange={mergeInfo?.timeRange}
                              currentUserId={user?.id}
                            />
                          </td>
                        );
                      };

                      return (
                        <tr key={day} className={`divide-x divide-slate-200/60 border-b border-slate-200/80 transition-colors ${isToday ? 'bg-orange-50/20' : 'hover:bg-slate-50/40'}`}>
                          <td className={`p-2 text-center align-middle font-bold text-xs ${
                            isToday ? 'bg-orange-50/80 text-orange-900 border-l-4 border-l-orange-500' : 'bg-slate-50/80 text-slate-700'
                          }`}>
                            <div className="flex flex-col items-center justify-center">
                              <span className="font-bold text-xs">{day.slice(0, 3)}</span>
                              <span className="text-[10px] font-normal text-slate-400 hidden sm:inline">{day.slice(3)}</span>
                              {isToday && (
                                <span className="text-[9px] font-black uppercase px-1 py-0.2 mt-1 rounded bg-orange-500 text-white shadow-xs">
                                  Today
                                </span>
                              )}
                            </div>
                          </td>

                          {renderPeriodTd(1)}
                          {renderPeriodTd(2)}

                          {/* Tea Break Column */}
                          <td className="p-0 text-center bg-amber-50/30 border-x border-amber-100/60 align-middle">
                            <div className="h-full min-h-[62px] flex items-center justify-center text-amber-300 select-none">
                              <span className="text-[10px] font-mono tracking-widest rotate-90 text-amber-400/80">|||</span>
                            </div>
                          </td>

                          {renderPeriodTd(3)}
                          {renderPeriodTd(4)}

                          {/* Lunch Break Column */}
                          <td className="p-0 text-center bg-orange-50/30 border-x border-orange-100/60 align-middle">
                            <div className="h-full min-h-[62px] flex items-center justify-center text-orange-300 select-none">
                              <span className="text-[10px] font-mono tracking-widest rotate-90 text-orange-400/80">|||</span>
                            </div>
                          </td>

                          {renderPeriodTd(5)}
                          {renderPeriodTd(6)}
                          {renderPeriodTd(7)}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Subject & Faculty Reference Table for the Selected Semester */}
            {semesterTimetableEntries.length > 0 && (() => {
              const seen = new Set();
              const legendRows = semesterTimetableEntries
                .filter((e) => {
                  if (!e.subject_code || seen.has(e.subject_code)) return false;
                  seen.add(e.subject_code);
                  return true;
                })
                .sort((a, b) => (a.subject_code || '').localeCompare(b.subject_code || ''));

              return (
                <div className="pt-4 border-t border-slate-200">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Subjects & Faculty Reference (Semester {currentSemester?.number})
                  </h4>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                          <th className="py-2.5 px-4 font-bold">Subject Code</th>
                          <th className="py-2.5 px-4 font-bold">Subject Name</th>
                          <th className="py-2.5 px-4 font-bold">Faculty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {legendRows.map((row) => {
                          const isMine = String(row.faculty_id) === String(user?.id);
                          return (
                            <tr key={row.subject_code} className={isMine ? 'bg-orange-50/40' : 'hover:bg-slate-50/60'}>
                              <td className="py-2 px-4 font-mono font-bold text-slate-900">{row.subject_code}</td>
                              <td className="py-2 px-4 text-slate-700">{row.subject_name}</td>
                              <td className="py-2 px-4 text-slate-700">
                                {row.faculty_name ? (
                                  <span className="inline-flex items-center gap-2">
                                    <span>{row.faculty_name} {row.faculty_code ? `[${row.faculty_code}]` : ''}</span>
                                    {isMine && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                                        You
                                      </span>
                                    )}
                                  </span>
                                ) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        </>
      )}
    </div>
  );
}

function TimetableSlotCell({ entries = [], span = 1, timeRange, currentUserId }) {
  if (!entries || entries.length === 0) {
    return (
      <div className="h-full min-h-[62px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/40 text-slate-300">
        <span className="text-[10px] font-mono tracking-wider text-slate-300 select-none">— Free —</span>
      </div>
    );
  }

  // Parallel / Multiple subjects in the same slot
  if (entries.length > 1) {
    return (
      <div className="h-full min-h-[62px] p-1 rounded-lg border border-purple-200 bg-purple-50/60 flex flex-col justify-center gap-1">
        {entries.map((e, idx) => {
          const isMine = String(e.faculty_id) === String(currentUserId);
          return (
            <div
              key={e.id || idx}
              className={`px-1.5 py-0.5 rounded text-[10px] flex items-center justify-between gap-1 ${
                isMine ? 'bg-orange-100 text-orange-950 font-bold ring-1 ring-orange-300' : 'bg-white/80 text-purple-950'
              }`}
            >
              <span className="font-mono font-bold truncate">{e.subject_code}</span>
              <span className="text-[9px] text-slate-500 shrink-0">{e.faculty_code || ''}</span>
            </div>
          );
        })}
      </div>
    );
  }

  const entry = entries[0];
  const isLab = Boolean(entry.is_lab || entry.session_type === 'lab');
  const isBlock = Boolean(!isLab && entry.session_type === 'block');
  const isActivity = Boolean(entry.is_generic_activity || entry.session_type === 'activity');
  const isMine = String(entry.faculty_id) === String(currentUserId);

  let styleClasses = 'bg-blue-50/70 border-blue-200 text-blue-950';
  if (isLab) styleClasses = 'bg-amber-50/80 border-amber-200 text-amber-950';
  else if (isBlock) styleClasses = 'bg-orange-50/80 border-orange-200 text-orange-950';
  else if (isActivity) styleClasses = 'bg-emerald-50/70 border-emerald-200 text-emerald-950';

  return (
    <div
      className={`h-full min-h-[62px] p-1.5 rounded-lg flex flex-col justify-between text-left border shadow-xs transition-all hover:shadow-sm ${styleClasses} ${
        isMine ? 'ring-2 ring-orange-500/70' : ''
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono font-bold text-xs truncate">{entry.subject_code}</span>
          <div className="flex items-center gap-1 shrink-0">
            {span > 1 && (
              <span className={`text-[9px] font-black px-1 py-0.2 rounded ${isLab ? 'bg-amber-400/90 text-amber-950' : 'bg-orange-300/90 text-orange-950'}`}>
                {span}h
              </span>
            )}
            {isMine && (
              <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-orange-500 text-white">
                You
              </span>
            )}
          </div>
        </div>
        <div className="text-[10.5px] font-medium text-slate-600 truncate leading-snug mt-0.5" title={entry.subject_name}>
          {entry.faculty_code || entry.faculty_name || '—'}
        </div>
      </div>
      {timeRange && (
        <div className="text-[9px] font-mono text-slate-500 mt-0.5">
          {timeRange}
        </div>
      )}
    </div>
  );
}
