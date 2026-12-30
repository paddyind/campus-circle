import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { getApiUrl, getApiHeaders } from '../../../api/client';
import EventRulesFields, { RULE_DEFAULTS, rulesFromEvent, rulesPayload } from './EventRulesFields';

const emptyEventForm = () => ({
  title: '',
  description: '',
  start_time: '',
  end_time: '',
  location: '',
  school_id: '',
  max_registrations: '',
  is_published: true,
  registration_cancellation_cutoff: '',
  ...RULE_DEFAULTS,
});

// The server's checks answer with a list, e.g. when the lowest age is above the highest
const errorText = ({ detail }, fallback) => (Array.isArray(detail) ? detail[0]?.msg?.replace('Value error, ', '') : detail) || fallback;

const ManageEvents = () => {
  const { token, currentTenant } = useSelector((state) => state.auth);
  const calendarImportEnabled = (currentTenant?.settings?.features?.calendar_import) !== false;
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [schools, setSchools] = useState([]);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [selectedEventTitle, setSelectedEventTitle] = useState('');
  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState(null);
  const [regPagination, setRegPagination] = useState({
    page: 1,
    limit: 10,
    total: 0
  });

  // Create / Edit event
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [eventForm, setEventForm] = useState(emptyEventForm());
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [editingEventId, setEditingEventId] = useState(null);
  const [showCalendarImportModal, setShowCalendarImportModal] = useState(false);
  const [calendarFile, setCalendarFile] = useState(null);
  const [calendarSchoolId, setCalendarSchoolId] = useState('');
  const [calendarDryRun, setCalendarDryRun] = useState(true);
  const [calendarImportLoading, setCalendarImportLoading] = useState(false);
  const [calendarImportResult, setCalendarImportResult] = useState(null);
  const [calendarImportError, setCalendarImportError] = useState(null);

  const fetchSchools = useCallback(async () => {
    try {
      const response = await fetch(getApiUrl('/events/schools/'), {
        headers: getApiHeaders(token),
      });
      if (response.ok) {
        const data = await response.json();
        setSchools(data || []);
      }
    } catch {
      setSchools([]);
    }
  }, [token]);

  const fetchEvents = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(getApiUrl('/events/'), {
        headers: getApiHeaders(token),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to fetch events' }));
        throw new Error(errorData.detail || `HTTP ${response.status}: Failed to fetch events`);
      }

      const data = await response.json();
      setEvents(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load events');
      console.error('Error fetching events:', err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchEvents();
    fetchSchools();
  }, [fetchEvents, fetchSchools, currentTenant?.slug]);

  const openRegistrationsModal = (eventId, eventTitle) => {
    setSelectedEventId(eventId);
    setSelectedEventTitle(eventTitle);
    setShowModal(true);
    setRegPagination(prev => ({ ...prev, page: 1 }));
    fetchRegistrations(eventId, 1);
  };

  const fetchRegistrations = async (eventId, page) => {
    try {
      setRegLoading(true);
      setRegError(null);
      const offset = (page - 1) * regPagination.limit;
      const response = await fetch(getApiUrl(`/events/${eventId}/registrations?limit=${regPagination.limit}&offset=${offset}`), {
        headers: {
          ...getApiHeaders(token),
        }
      });

      if (!response.ok) {
        throw new Error('Failed to fetch registrations');
      }

      const data = await response.json();
      setRegistrations(data.registrations || []);
      setRegPagination(prev => ({ ...prev, total: data.total, page }));
    } catch (err) {
      setRegError(err.message || 'Failed to load registrations');
    } finally {
      setRegLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    fetchRegistrations(selectedEventId, newPage);
  };

  const closeModal = () => {
    setShowModal(false);
    setSelectedEventId(null);
    setRegistrations([]);
    setRegError(null);
  };

  const handleDeleteEvent = async (eventId) => {
    try {
      const response = await fetch(getApiUrl(`/events/${eventId}`), {
        method: 'DELETE',
        headers: getApiHeaders(token),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to delete event: ${response.status}`);
      }
      await fetchEvents();
    } catch (err) {
      setError(err.message || 'Failed to delete event');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          <p className="mt-4 text-gray-600">Loading events...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800">Error: {error}</p>
        </div>
      </div>
    );
  }

  const openCreateModal = () => {
    setEventForm(emptyEventForm());
    setFormError(null);
    setShowCreateModal(true);
  };

  // datetime-local inputs hold local time, so never fill them from toISOString() (UTC)
  const toLocalInput = (value) => {
    if (!value) return '';
    const d = new Date(value);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 16);
  };

  const defaultCutoffFromStart = (start) =>
    start ? toLocalInput(new Date(start).getTime() - 48 * 60 * 60 * 1000) : '';

  const openEditModal = (event) => {
    const start = toLocalInput(event.start_time);
    const end = toLocalInput(event.end_time);
    const cutoff = toLocalInput(event.registration_cancellation_cutoff) || defaultCutoffFromStart(event.start_time);
    setEventForm({
      title: event.title || '',
      description: event.description || '',
      start_time: start,
      end_time: end,
      location: event.location || '',
      school_id: event.school_id || '',
      max_registrations: event.max_registrations != null ? String(event.max_registrations) : '',
      is_published: event.is_published !== false,
      registration_cancellation_cutoff: cutoff,
      ...rulesFromEvent(event, toLocalInput),
    });
    setEditingEventId(event.id);
    setFormError(null);
    setShowEditModal(true);
  };

  const handleCalendarImport = async (e) => {
    e.preventDefault();
    if (!calendarFile || !token) return;
    setCalendarImportLoading(true);
    setCalendarImportError(null);
    setCalendarImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', calendarFile);
      if (calendarSchoolId) formData.append('school_id', calendarSchoolId);
      if (calendarDryRun) formData.append('dry_run', 'true');
      const response = await fetch(getApiUrl('/events/import-calendar'), {
        method: 'POST',
        headers: getApiHeaders(token),
        body: formData,
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || 'Import failed');
      }
      const data = await response.json();
      setCalendarImportResult(data);
      if (!data.dry_run) fetchEvents();
    } catch (err) {
      setCalendarImportError(err.message || 'Import failed');
    } finally {
      setCalendarImportLoading(false);
    }
  };

  const handleEventFormChange = (field, value) => {
    setEventForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'start_time' && value && !prev.registration_cancellation_cutoff) {
        next.registration_cancellation_cutoff = defaultCutoffFromStart(value);
      }
      return next;
    });
  };

  const buildEventPayload = () => {
    const payload = {
      title: eventForm.title.trim(),
      description: eventForm.description.trim() || null,
      location: eventForm.location.trim() || null,
      school_id: eventForm.school_id || null,
      is_published: eventForm.is_published,
      ...rulesPayload(eventForm),
    };
    if (eventForm.start_time) payload.start_time = new Date(eventForm.start_time).toISOString();
    if (eventForm.end_time) payload.end_time = new Date(eventForm.end_time).toISOString();
    const cutoffVal = eventForm.registration_cancellation_cutoff
      ? new Date(eventForm.registration_cancellation_cutoff).toISOString()
      : (eventForm.start_time ? new Date(new Date(eventForm.start_time).getTime() - 48 * 60 * 60 * 1000).toISOString() : null);
    payload.registration_cancellation_cutoff = cutoffVal;
    if (eventForm.max_registrations !== '') {
      const n = parseInt(eventForm.max_registrations, 10);
      if (!isNaN(n)) payload.max_registrations = n;
    }
    return payload;
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!eventForm.title.trim()) {
      setFormError('Title is required');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    try {
      const response = await fetch(getApiUrl('/events/'), {
        method: 'POST',
        headers: {
          ...getApiHeaders(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(buildEventPayload()),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(errorText(err, 'Failed to create event'));
      }
      setShowCreateModal(false);
      fetchEvents();
    } catch (err) {
      setFormError(err.message || 'Failed to create event');
    } finally {
      setFormLoading(false);
    }
  };

  const handleUpdateEvent = async (e) => {
    e.preventDefault();
    if (!editingEventId || !eventForm.title.trim()) {
      setFormError('Title is required');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    try {
      const response = await fetch(getApiUrl(`/events/${editingEventId}`), {
        method: 'PUT',
        headers: {
          ...getApiHeaders(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(buildEventPayload()),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(errorText(err, 'Failed to update event'));
      }
      setShowEditModal(false);
      setEditingEventId(null);
      fetchEvents();
    } catch (err) {
      setFormError(err.message || 'Failed to update event');
    } finally {
      setFormLoading(false);
    }
  };

  // A plain function, not a component: a component defined here is rebuilt on every keystroke and loses focus
  const renderEventForm = ({ onSubmit, submitLabel }) => (
    <form onSubmit={onSubmit} className="space-y-4">
      {formError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm">{formError}</div>
      )}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
        <input
          type="text"
          value={eventForm.title}
          onChange={(e) => handleEventFormChange('title', e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2"
          required
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
        <textarea
          value={eventForm.description}
          onChange={(e) => handleEventFormChange('description', e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2"
          rows={3}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Start time *</label>
          <input
            type="datetime-local"
            value={eventForm.start_time}
            onChange={(e) => handleEventFormChange('start_time', e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2"
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">End time</label>
          <input
            type="datetime-local"
            value={eventForm.end_time}
            onChange={(e) => handleEventFormChange('end_time', e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2"
          />
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
        <input
          type="text"
          value={eventForm.location}
          onChange={(e) => handleEventFormChange('location', e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">School</label>
        <select
          value={eventForm.school_id}
          onChange={(e) => handleEventFormChange('school_id', e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2"
        >
          <option value="">— Select —</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Max registrations</label>
        <input
          type="number"
          min="0"
          value={eventForm.max_registrations}
          onChange={(e) => handleEventFormChange('max_registrations', e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Cancel by (optional)</label>
        <input
          type="datetime-local"
          value={eventForm.registration_cancellation_cutoff}
          onChange={(e) => handleEventFormChange('registration_cancellation_cutoff', e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2"
        />
        <p className="text-xs text-gray-500 mt-1">After this time, parents/students cannot cancel registration. Leave empty to use event start time.</p>
      </div>
      <EventRulesFields form={eventForm} onChange={handleEventFormChange} />
      <div className="flex items-center">
        <input
          type="checkbox"
          id="is_published"
          checked={eventForm.is_published}
          onChange={(e) => handleEventFormChange('is_published', e.target.checked)}
          className="rounded border-gray-300"
        />
        <label htmlFor="is_published" className="ml-2 text-sm text-gray-700">Published (visible to users)</label>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={() => { setShowCreateModal(false); setShowEditModal(false); setFormError(null); }}
          className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={formLoading}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
        >
          {formLoading ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Manage Events</h1>
        <div className="flex gap-2">
          {calendarImportEnabled && (
            <button
              type="button"
              onClick={() => { setShowCalendarImportModal(true); setCalendarImportResult(null); setCalendarImportError(null); }}
              className="bg-sky-600 text-white px-4 py-2 rounded-lg hover:bg-sky-700"
            >
              Import Calendar (iCal/PDF/Image)
            </button>
          )}
          <button 
            onClick={openCreateModal}
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700"
          >
            Create Event
          </button>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="bg-white rounded-lg shadow-lg p-12 text-center">
          <p className="text-gray-600">No events found. Create your first event to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {events.map((event) => (
            <div key={event.id} className="bg-white rounded-lg shadow-lg p-6">
              <h3 className="text-xl font-bold text-gray-900 mb-2">{event.title}</h3>
              {event.audience === 'open' && <p className="mb-2"><span className="px-2 py-1 rounded text-xs font-semibold bg-green-100 text-green-800">Open to other schools</span></p>}
              <p className="text-gray-600 text-sm mb-4">{event.description}</p>
              <div className="space-y-2 mb-4">
                {event.start_time && (
                  <p className="text-sm text-gray-600">
                    <strong>Start:</strong> {new Date(event.start_time).toLocaleString()}
                  </p>
                )}
                {event.location && (
                  <p className="text-sm text-gray-600">
                    <strong>Location:</strong> {event.location}
                  </p>
                )}
                <div className="flex justify-between items-center text-sm text-gray-600">
                  <p>
                    <strong>Registrations:</strong> {event.current_registrations || 0} / {event.max_registrations || '∞'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/events/${event.id}`}
                  state={{ from: 'manage-events' }}
                  className="flex-auto whitespace-nowrap bg-indigo-600 text-white px-3 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 text-center"
                >
                  View Details
                </Link>
                <button
                  type="button"
                  onClick={() => openRegistrationsModal(event.id, event.title)}
                  className="flex-auto whitespace-nowrap bg-sky-600 text-white px-3 py-2 rounded-lg text-sm font-semibold hover:bg-sky-700"
                >
                  Registrations
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(event)}
                  className="flex-auto whitespace-nowrap bg-gray-200 text-gray-700 px-3 py-2 rounded-lg text-sm font-semibold hover:bg-gray-300"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm('Delete this event? Registrations will be removed.') && handleDeleteEvent(event.id)}
                  className="px-3 py-2 rounded-lg text-sm font-semibold bg-red-100 text-red-700 hover:bg-red-200"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Calendar Import Modal */}
      {showCalendarImportModal && (
        <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true">
          <div className="flex items-center justify-center min-h-screen pt-4 px-4 pb-20">
            <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-[101]" onClick={() => setShowCalendarImportModal(false)} aria-hidden="true" />
            <div className="relative z-[102] inline-block bg-white rounded-lg shadow-xl text-left overflow-hidden sm:my-8 sm:max-w-lg sm:w-full">
              <div className="px-4 pt-5 pb-4 sm:p-6">
                <h3 className="text-lg font-medium text-gray-900 mb-4">Import events from calendar</h3>
                <p className="text-sm text-gray-600 mb-3">
                  Upload an iCal (.ics), PDF, or image (PNG/JPG). For PDFs and images we extract dates and event names from the text. Works with school annual calendars and similar documents.
                </p>
                <form onSubmit={handleCalendarImport} className="space-y-4">
                  {calendarImportError && (
                    <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm">{calendarImportError}</div>
                  )}
                  {calendarImportResult && (
                    <div className={`px-3 py-2 rounded text-sm border ${
                      calendarImportResult.message?.includes('No events') || calendarImportResult.extracted_count === 0
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-green-50 border-green-200 text-green-700'
                    }`}>
                      {calendarImportResult.dry_run
                        ? (calendarImportResult.message ?? `Preview: ${calendarImportResult.extracted_count ?? 0} events extracted`)
                        : (calendarImportResult.message ?? `Created: ${calendarImportResult.created}, Updated: ${calendarImportResult.updated}`)}
                    </div>
                  )}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">File (.ics, .pdf, .png, .jpg)</label>
                    <input
                      type="file"
                      accept=".ics,.ical,.pdf,.png,.jpg,.jpeg"
                      onChange={(e) => setCalendarFile(e.target.files?.[0] || null)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">School (optional)</label>
                    <select
                      value={calendarSchoolId}
                      onChange={(e) => setCalendarSchoolId(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2"
                    >
                      <option value="">— None —</option>
                      {schools.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="calendarDryRun"
                      checked={calendarDryRun}
                      onChange={(e) => setCalendarDryRun(e.target.checked)}
                      className="rounded border-gray-300"
                    />
                    <label htmlFor="calendarDryRun" className="text-sm text-gray-700">
                      Preview only (no save)
                    </label>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCalendarImportModal(false)}
                      className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!calendarFile || calendarImportLoading}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {calendarImportLoading ? 'Importing...' : 'Import'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Event Modal - content above overlay via relative z-10 */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true">
          <div className="flex items-center justify-center min-h-screen pt-4 px-4 pb-20">
            <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-[101]" onClick={() => setShowCreateModal(false)} aria-hidden="true" />
            <div className="relative z-[102] inline-block bg-white rounded-lg shadow-xl text-left overflow-hidden sm:my-8 sm:max-w-lg sm:w-full">
              <div className="px-4 pt-5 pb-4 sm:p-6">
                <h3 className="text-lg font-medium text-gray-900 mb-4">Create Event</h3>
                {renderEventForm({ onSubmit: handleCreateEvent, submitLabel: 'Create Event' })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Event Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true">
          <div className="flex items-center justify-center min-h-screen pt-4 px-4 pb-20">
            <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-[101]" onClick={() => { setShowEditModal(false); setEditingEventId(null); }} aria-hidden="true" />
            <div className="relative z-[102] inline-block bg-white rounded-lg shadow-xl text-left overflow-hidden sm:my-8 sm:max-w-lg sm:w-full">
              <div className="px-4 pt-5 pb-4 sm:p-6">
                <h3 className="text-lg font-medium text-gray-900 mb-4">Edit Event</h3>
                {renderEventForm({ onSubmit: handleUpdateEvent, submitLabel: 'Save Changes' })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Registrations Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
          <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" aria-hidden="true" onClick={closeModal}></div>
            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

            <div className="inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-4xl sm:w-full">
              <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                <div className="sm:flex sm:items-start">
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left w-full">
                    <h3 className="text-lg leading-6 font-medium text-gray-900" id="modal-title">
                      Registrations for {selectedEventTitle}
                    </h3>
                    <div className="mt-4">
                      {regLoading && registrations.length === 0 ? (
                        <div className="text-center py-4">Loading...</div>
                      ) : regError ? (
                        <div className="text-red-500">{regError}</div>
                      ) : registrations.length === 0 ? (
                        <div className="text-gray-500 py-4">No registrations found.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-gray-50">
                              <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Student</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">School/Class</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Parent</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Contact</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                              </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                              {registrations.map((reg, idx) => (
                                <tr key={idx}>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                                    {reg.student_name}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    {reg.school_name || 'N/A'} - {reg.class_name || 'N/A'}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    {reg.parent_name || 'N/A'}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    <div>{reg.parent_email}</div>
                                    <div className="text-xs">{reg.parent_phone}</div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    {new Date(reg.registered_at).toLocaleDateString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Pagination for Modal */}
                      {Math.ceil(regPagination.total / regPagination.limit) > 1 && (
                        <div className="flex justify-between items-center mt-4">
                          <button
                            onClick={() => handlePageChange(Math.max(regPagination.page - 1, 1))}
                            disabled={regPagination.page === 1}
                            className="px-3 py-1 border rounded text-sm disabled:opacity-50"
                          >
                            Previous
                          </button>
                          <span className="text-sm text-gray-600">
                            Page {regPagination.page} of {Math.ceil(regPagination.total / regPagination.limit)}
                          </span>
                          <button
                            onClick={() => handlePageChange(Math.min(regPagination.page + 1, Math.ceil(regPagination.total / regPagination.limit)))}
                            disabled={regPagination.page === Math.ceil(regPagination.total / regPagination.limit)}
                            className="px-3 py-1 border rounded text-sm disabled:opacity-50"
                          >
                            Next
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  className="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                  onClick={closeModal}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManageEvents;
