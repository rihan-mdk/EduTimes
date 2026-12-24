/**
 * Centralized API client for YenSync
 */

import { debugLogger } from './utils/debugLogger';

// In production: set VITE_API_URL=https://your-backend.onrender.com in env vars
// In local dev: falls back to '/api' (proxied by Vite to http://localhost:5000)
const rawApiUrl = import.meta.env.VITE_API_URL;
const API_BASE = rawApiUrl
  ? (rawApiUrl.endsWith('/api') ? rawApiUrl : `${rawApiUrl.replace(/\/+$/, '')}/api`)
  : '/api';

export async function apiRequest(endpoint, options = {}) {
  const startTime = Date.now();
  const method = (options.method || 'GET').toUpperCase();
  const rawBody = options.body;

  const token = localStorage.getItem('yensync_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const config = {
    ...options,
    headers,
  };

  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, config);
    const data = await response.json().catch(() => ({}));
    const duration = Date.now() - startTime;

    if (!response.ok) {
      let errMessage = data.error || `HTTP Error ${response.status}`;
      if (response.status === 503 && !data.error) {
        errMessage = 'Backend service is waking up or temporarily unavailable. Please wait a few seconds and try again.';
      } else if (response.status === 429 && !data.error) {
        errMessage = 'Server is busy waking up. Please wait 15–30 seconds and try again.';
      }
      const error = new Error(errMessage);
      error.status = response.status;
      error.data = data;

      debugLogger.logApiFailure({
        endpoint,
        method,
        status: response.status,
        statusText: response.statusText,
        duration,
        requestBody: rawBody,
        responseBody: data,
        error,
      });

      throw error;
    }

    return data;
  } catch (err) {
    const duration = Date.now() - startTime;

    // Detect network-level failures (server down, CORS preflight blocked, cold start).
    // These appear as TypeError: "Failed to fetch" with no HTTP status — the browser
    // cannot reach the server at all, so no CORS headers are received.
    if (err instanceof TypeError && err.message.toLowerCase().includes('fetch')) {
      const friendly = new Error(
        'Unable to reach the server. It may be starting up — please wait a few seconds and try again.'
      );
      friendly.isNetworkError = true;

      debugLogger.logApiFailure({
        endpoint,
        method,
        status: 0,
        statusText: 'Network Error / Cold Start',
        duration,
        requestBody: rawBody,
        responseBody: null,
        error: err,
      });

      throw friendly;
    }

    // Log if it wasn't already logged above
    if (!err.status) {
      debugLogger.logApiFailure({
        endpoint,
        method,
        status: 0,
        statusText: 'Client Error',
        duration,
        requestBody: rawBody,
        responseBody: null,
        error: err,
      });
    }

    if (err.status === 401) {
      // Auto logout on token expiration
      localStorage.removeItem('yensync_token');
      localStorage.removeItem('yensync_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    throw err;
  }
}

export const api = {
  // Fire-and-forget health ping to wake Render backend during splash screen
  wakeBackend: () => {
    fetch(`${API_BASE}/health`).catch(() => {});
  },

  // Auth
  login: (faculty_code, password, department_id = null, department_code = null) => 
    apiRequest('/auth/login', { method: 'POST', body: { faculty_code, password, department_id, department_code } }),
  checkDepartment: (department_code) =>
    apiRequest('/auth/check-department', { method: 'POST', body: { department_code } }),
  setupDepartment: (data) =>
    apiRequest('/auth/setup-department', { method: 'POST', body: data }),
  getMe: () => apiRequest('/auth/me'),
  updateProfile: (data) => apiRequest('/auth/profile', { method: 'PUT', body: data }),

  // Departments
  getPublicDepartments: () => apiRequest('/departments/public').catch(() => apiRequest('/departments')),
  getDepartments: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/departments${qs ? `?${qs}` : ''}`);
  },
  createDepartment: (data) => apiRequest('/departments', { method: 'POST', body: data }),
  updateDepartment: (id, data) => apiRequest(`/departments/${id}`, { method: 'PUT', body: data }),
  deleteDepartment: (id) => apiRequest(`/departments/${id}`, { method: 'DELETE' }),

  // Faculty
  getFaculty: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/faculty${qs ? `?${qs}` : ''}`);
  },
  createFaculty: (data) => apiRequest('/faculty', { method: 'POST', body: data }),
  // createFacultyRaw: returns { status, data } without throwing, so callers can handle 409 conflicts
  createFacultyRaw: async (data) => {
    const token = localStorage.getItem('yensync_token');
    const response = await fetch(`${API_BASE}/faculty`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });
    const json = await response.json().catch(() => ({}));
    return { status: response.status, data: json };
  },
  updateFaculty: (id, data) => apiRequest(`/faculty/${id}`, { method: 'PUT', body: data }),
  deleteFaculty: (id) => apiRequest(`/faculty/${id}`, { method: 'DELETE' }),
  deleteAllFaculty: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/faculty/all${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
  },

  // Semesters
  getSemesters: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/semesters${qs ? `?${qs}` : ''}`);
  },
  createSemester: (data) => apiRequest('/semesters', { method: 'POST', body: data }),
  updateSemester: (id, data) => apiRequest(`/semesters/${id}`, { method: 'PUT', body: data }),
  deleteSemester: (id) => apiRequest(`/semesters/${id}`, { method: 'DELETE' }),

  // Subjects
  getSubjects: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/subjects${qs ? `?${qs}` : ''}`);
  },
  createSubject: (data) => apiRequest('/subjects', { method: 'POST', body: data }),
  updateSubject: (id, data) => apiRequest(`/subjects/${id}`, { method: 'PUT', body: data }),
  deleteSubject: (id) => apiRequest(`/subjects/${id}`, { method: 'DELETE' }),
  deleteAllSubjects: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/subjects/all${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
  },

  // Timeslots
  getTimeslots: () => apiRequest('/timeslots'),
  createTimeslot: (data) => apiRequest('/timeslots', { method: 'POST', body: data }),
  updateTimeslot: (id, data) => apiRequest(`/timeslots/${id}`, { method: 'PUT', body: data }),
  deleteTimeslot: (id) => apiRequest(`/timeslots/${id}`, { method: 'DELETE' }),

  // Timetable
  getTimetable: (params = {}) => {
    const searchParams = new URLSearchParams(params);
    return apiRequest(`/timetable?${searchParams.toString()}`);
  },
  validateMove: (data) => apiRequest('/timetable/validate-move', { method: 'POST', body: data }),
  createTimetableEntry: (data) => apiRequest('/timetable', { method: 'POST', body: data }),
  updateTimetableEntry: (id, data) => apiRequest(`/timetable/${id}`, { method: 'PUT', body: data }),
  deleteTimetableEntry: (id) => apiRequest(`/timetable/${id}`, { method: 'DELETE' }),
  autoGenerateTimetable: (academic_year, overwrite = true, department_id = null) => 
    apiRequest('/timetable/auto-generate', { method: 'POST', body: { academic_year, overwrite, department_id } }),
  clearTimetable: (data) => apiRequest('/timetable/clear', { method: 'POST', body: data }),

  // Calendar
  getCalendar: () => apiRequest('/calendar'),

  // Faculty External Commitments (busy slots)
  getFacultyBusySlots: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/faculty-busy-slots${qs ? `?${qs}` : ''}`);
  },
  createFacultyBusySlots: (data) => apiRequest('/faculty-busy-slots', { method: 'POST', body: data }),
  deleteFacultyBusySlot: (id) => apiRequest(`/faculty-busy-slots/${id}`, { method: 'DELETE' }),

  // Subject Allotment & Course Preferences
  getAllotmentSessions: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/allotment/sessions${qs ? `?${qs}` : ''}`);
  },
  createAllotmentSession: (data) => apiRequest('/allotment/sessions', { method: 'POST', body: data }),
  getAllotmentSessionDetails: (id) => apiRequest(`/allotment/sessions/${id}`),
  updateAllotmentSessionStatus: (id, data) => apiRequest(`/allotment/sessions/${id}/status`, { method: 'PATCH', body: data }),
  syncAllotmentToMasterData: (id) => apiRequest(`/allotment/sessions/${id}/sync`, { method: 'POST' }),
  addAllotmentCourse: (data) => apiRequest('/allotment/courses', { method: 'POST', body: data }),
  updateAllotmentCourse: (id, data) => apiRequest(`/allotment/courses/${id}`, { method: 'PUT', body: data }),
  deleteAllotmentCourse: (id) => apiRequest(`/allotment/courses/${id}`, { method: 'DELETE' }),
  allotCourseFaculty: (course_id, data) => apiRequest(`/allotment/courses/${course_id}/allot`, { method: 'POST', body: data }),
  getFacultyAllotmentSheet: () => apiRequest('/allotment/faculty/sheet'),
  submitFacultyCoursePreferences: (data) => apiRequest('/allotment/faculty/preferences', { method: 'POST', body: data }),
};
