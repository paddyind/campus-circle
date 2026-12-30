import React, { useEffect, useState, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useParams, Link, useLocation } from 'react-router-dom';
import { apiCall, getApiUrl, getApiHeaders } from '../../../api/client';
import { fetchEventById, registerForEvent, cancelRegistration } from '../eventsSlice';
import { fetchMyEvents } from '../../dashboard/dashboardSlice';
import ChildSelectionModal from './ChildSelectionModal';
import RegistrationsModal from './RegistrationsModal';
import { ApprovalBadge } from '../../joining/fields';
import { formatDeadline, whoCanApply } from '../../interschool/rules';

const EventDetailPage = () => {
  const { id } = useParams();
  const location = useLocation();
  const dispatch = useDispatch();
  const { currentEvent, registeredEvents, loading, error } = useSelector((state) => state.events);
  const { token, user } = useSelector((state) => state.auth);
  const { profile } = useSelector((state) => state.dashboard);
  const isAdmin = user?.role === 'admin' || profile?.role === 'admin';
  const canViewRegistrations = ['admin', 'event_organizer', 'event_owner'].some(role => role === user?.role || role === profile?.role);
  const isParent = user?.role === 'parent' || profile?.role === 'parent';
  const [showChildModal, setShowChildModal] = useState(false);
  const [showCancelChildModal, setShowCancelChildModal] = useState(false);
  const [showRegistrationsModal, setShowRegistrationsModal] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [myRegistrations, setMyRegistrations] = useState([]);
  const [myApplications, setMyApplications] = useState([]); // where the organizer approves each registration
  const [registerError, setRegisterError] = useState('');
  const [resources, setResources] = useState([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState('details');
  const [uploadVisibility, setUploadVisibility] = useState('participants');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  const eventStorageEnabled = (useSelector((s) => s.auth.currentTenant)?.settings?.features?.event_storage) !== false;

  const fetchResources = useCallback(async () => {
    if (!id || !eventStorageEnabled) return;
    setResourcesLoading(true);
    try {
      const res = await fetch(getApiUrl(`/events/${id}/resources`), { headers: getApiHeaders(token) });
      if (res.ok) {
        const data = await res.json();
        setResources(data || []);
      }
    } catch {
      setResources([]);
    } finally {
      setResourcesLoading(false);
    }
  }, [id, token, eventStorageEnabled]);

  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile || !token || !id) return;
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('category', uploadCategory);
      formData.append('visibility', uploadCategory === 'agreements' ? 'private' : uploadVisibility);
      const res = await fetch(getApiUrl(`/events/${id}/resources`), {
        method: 'POST',
        headers: getApiHeaders(token),
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Upload failed');
      }
      setUploadFile(null);
      fetchResources();
    } catch (err) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteResource = async (resId) => {
    if (!window.confirm('Delete this resource?')) return;
    try {
      const res = await fetch(getApiUrl(`/events/${id}/resources/${resId}`), {
        method: 'DELETE',
        headers: getApiHeaders(token),
      });
      if (res.ok) fetchResources();
    } catch {
      // ignore
    }
  };

  // Determine back link based on where user came from
  const fromManageEvents = location.state?.from === 'manage-events' || location.pathname.includes('/admin');
  const backLink = fromManageEvents ? '/admin/events' : '/events';

  useEffect(() => {
    if (!id) return;
    if (currentEvent?.id === id) return;
    dispatch(fetchEventById(id));
  }, [dispatch, id, currentEvent?.id]);

  useEffect(() => {
    if (!token) return;
    dispatch(fetchMyEvents());
  }, [dispatch, token]);

  useEffect(() => {
    if (!token || !id || !registeredEvents?.includes(id)) {
      setMyRegistrations([]);
      return;
    }
    fetch(getApiUrl(`/users/me/events/${id}/registrations`), {
      headers: getApiHeaders(token),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setMyRegistrations(data.registrations || []))
      .catch(() => setMyRegistrations([]));
  }, [token, id, registeredEvents]);

  const loadApplications = useCallback(() => {
    if (!token || isAdmin) return;
    apiCall('/open-events/mine').then((all) => setMyApplications(all.filter((a) => a.event_id === id && a.status !== 'approved'))).catch(() => {});
  }, [token, id, isAdmin]);
  useEffect(() => { loadApplications(); }, [loadApplications]);

  const register = (studentId = null) => {
    setRegisterError('');
    return dispatch(registerForEvent({ eventId: id, studentId })).then((result) => {
      if (registerForEvent.fulfilled.match(result)) {
        dispatch(fetchEventById(id)); // new seat count
        loadApplications();
      } else setRegisterError(result.payload || 'Failed to register');
    });
  };

  const handleRegister = () => {
    if (isParent) {
      // For parents, show child selection modal
      setShowChildModal(true);
    } else {
      // For students, register directly
      register();
    }
  };

  const handleChildSelect = (studentId) => {
    if (!id) {
      console.error('Event ID is missing');
      return;
    }
    setShowChildModal(false);
    register(studentId);
  };

  const handleCancelClick = () => {
    setCancelError(null);
    if (isParent) setShowCancelChildModal(true);
    else {
      dispatch(cancelRegistration({ eventId: id })).then((result) => {
        if (cancelRegistration.fulfilled.match(result)) {
          dispatch(fetchEventById(id));
          dispatch(fetchMyEvents());
        } else if (cancelRegistration.rejected.match(result)) {
          setCancelError(result.payload || 'Failed to cancel');
        }
      });
    }
  };

  const handleCancelChildSelect = (studentId) => {
    setShowCancelChildModal(false);
    dispatch(cancelRegistration({ eventId: id, studentId })).then((result) => {
      if (cancelRegistration.fulfilled.match(result)) {
        dispatch(fetchEventById(id));
        dispatch(fetchMyEvents());
      } else if (cancelRegistration.rejected.match(result)) {
        setCancelError(result.payload || 'Failed to cancel');
      }
    });
  };

  if (loading) {
    return <div className="text-center py-12">Loading...</div>;
  }

  if (error) {
    return <div className="text-center py-12 text-red-500">Error: {error}</div>;
  }

  if (!currentEvent) {
    return <div className="text-center py-12">Event not found.</div>;
  }

  const isRegistered = registeredEvents && registeredEvents.includes(currentEvent.id);
  const cutoffDt = new Date(currentEvent.registration_cancellation_cutoff || currentEvent.start_time);
  const canCancel = isRegistered && !isNaN(cutoffDt.getTime()) && new Date() < cutoffDt;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-4">
        <Link
          to={backLink}
          className="inline-flex items-center text-indigo-600 hover:text-indigo-700 font-medium"
        >
          <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          {fromManageEvents ? 'Back to Manage Events' : 'Back to All Events'}
        </Link>
      </div>
      <div className="bg-white shadow-lg rounded-lg overflow-hidden">
        <div className="p-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">{currentEvent.title}</h1>
          <p className="text-gray-600 mb-6">{currentEvent.description}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <h2 className="text-xl font-semibold text-gray-800 mb-2">Schedule</h2>
              {currentEvent.start_time ? (
                <>
                  <p className="text-gray-600"><strong>Date:</strong> {new Date(currentEvent.start_time).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                  <p className="text-gray-600"><strong>Time:</strong> {new Date(currentEvent.start_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })} - {currentEvent.end_time ? new Date(currentEvent.end_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'TBD'}</p>
                </>
              ) : currentEvent.date ? (
                <>
                  <p className="text-gray-600"><strong>Date:</strong> {new Date(currentEvent.date).toLocaleDateString()}</p>
                  <p className="text-gray-600"><strong>Time:</strong> {currentEvent.start_time || 'TBD'} - {currentEvent.end_time || 'TBD'}</p>
                </>
              ) : (
                <p className="text-gray-600">Date and time to be announced</p>
              )}
            </div>
            <div>
              <h2 className="text-xl font-semibold text-gray-800 mb-2">Venue</h2>
              <p className="text-gray-600">{currentEvent.location}</p>
            </div>
          </div>

          {(currentEvent.max_registrations || currentEvent.current_registrations) && (
            <div className="mb-6 p-4 bg-gray-50 rounded-lg">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-semibold text-gray-800 mb-2">Registration Status</h2>
                  <p className="text-gray-600">
                    <strong>Registered:</strong> {currentEvent.current_registrations || 0}
                    {currentEvent.max_registrations && (
                      <>
                        {' of '}
                        <strong>{currentEvent.max_registrations}</strong>
                        {' places taken'}
                        {currentEvent.current_registrations >= currentEvent.max_registrations && (
                          <span className="ml-2 text-red-600 font-semibold">(Event Full)</span>
                        )}
                      </>
                    )}
                  </p>
                </div>
                {canViewRegistrations && (currentEvent.current_registrations || 0) > 0 && (
                  <button
                    onClick={() => setShowRegistrationsModal(true)}
                    className="mt-1 bg-indigo-100 text-indigo-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-200 transition-colors"
                  >
                    View Registered Members
                  </button>
                )}
              </div>
            </div>
          )}

          {(whoCanApply(currentEvent).length > 0 || currentEvent.application_deadline || currentEvent.needs_approval || currentEvent.audience === 'open') && (
            <div className="mb-6">
              <h2 className="text-xl font-semibold text-gray-800 mb-2">Who can take part</h2>
              <ul className="text-gray-600 list-disc list-inside">
                {whoCanApply({ ...currentEvent, max_per_school: null }).map((t) => <li key={t}>{t}</li>)}
                {currentEvent.application_deadline && <li>Register by {formatDeadline(currentEvent.application_deadline)}</li>}
                {currentEvent.needs_approval && <li>The organizer approves each registration</li>}
                {currentEvent.audience === 'open' && <li>Children from other schools can take part too</li>}
              </ul>
            </div>
          )}

          {myApplications.map((a) => (
            <p key={a.id} className="mb-3 p-3 bg-gray-50 rounded-lg text-gray-800">
              {a.full_name}: <ApprovalBadge status={a.status} />{' '}
              <Link to="/my-applications" className="text-indigo-600 hover:underline">My applications</Link>
            </p>
          ))}
          {registerError && <p role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{registerError}</p>}

          {cancelError && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{cancelError}</div>
          )}

          {eventStorageEnabled && (
            <div className="mt-8 pt-6 border-t border-gray-200">
              <h2 className="text-xl font-semibold text-gray-800 mb-3">Event Resources</h2>
              {resourcesLoading ? (
                <p className="text-gray-500 text-sm">Loading resources...</p>
              ) : (
                <>
                  <div className="space-y-2 mb-4">
                    {resources.length === 0 ? (
                      <p className="text-gray-500 text-sm">None available</p>
                    ) : (
                    resources.map((r) => (
                      <div key={r.id} className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-900">{r.filename}</span>
                          <span className="text-xs text-gray-500">({r.category})</span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(getApiUrl(`/events/${id}/resources/${r.id}/download`), {
                                headers: getApiHeaders(token),
                              });
                              if (!res.ok) return;
                              const blob = await res.blob();
                              const u = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = u;
                              a.download = r.filename || 'download';
                              a.click();
                              URL.revokeObjectURL(u);
                            }}
                            className="text-indigo-600 hover:text-indigo-800 text-sm font-medium"
                          >
                            Download
                          </button>
                          {canViewRegistrations && (
                            <button
                              type="button"
                              onClick={() => handleDeleteResource(r.id)}
                              className="text-red-600 hover:text-red-800 text-sm font-medium"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                    )}
                  </div>
                  {canViewRegistrations && (
                    <form onSubmit={handleUpload} className="flex flex-wrap items-end gap-2 p-4 bg-gray-50 rounded-lg">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Category</label>
                        <select
                          value={uploadCategory}
                          onChange={(e) => setUploadCategory(e.target.value)}
                          className="text-sm border border-gray-300 rounded px-2 py-1.5"
                        >
                          <option value="details">Details (docs, materials)</option>
                          <option value="media">Media (pics, videos)</option>
                          <option value="agreements">Agreements (private)</option>
                        </select>
                      </div>
                      {uploadCategory !== 'agreements' && (
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Visibility</label>
                          <select
                            value={uploadVisibility}
                            onChange={(e) => setUploadVisibility(e.target.value)}
                            className="text-sm border border-gray-300 rounded px-2 py-1.5"
                          >
                            <option value="public">Everyone at school</option>
                            <option value="participants">Participants only (guests too)</option>
                            <option value="private">Organizers only</option>
                          </select>
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">File</label>
                        <input
                          type="file"
                          onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                          className="text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!uploadFile || uploading}
                        className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {uploading ? 'Uploading...' : 'Upload'}
                      </button>
                      {uploadError && <span className="text-red-600 text-sm">{uploadError}</span>}
                    </form>
                  )}
                </>
              )}
            </div>
          )}
          {token && !isAdmin && (
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              {isRegistered ? (
                <>
                  <Link to="/my-events" className="flex-1 bg-green-500 text-white px-6 py-3 rounded-lg font-semibold hover:bg-green-600 transition-colors text-center">
                    View Registration
                  </Link>
                  {canCancel && (
                    isParent && myRegistrations.length > 0 ? (
                      myRegistrations.map((r) => {
                        const firstName = (r.full_name || '').trim().split(/\s+/)[0] || 'Child';
                        return (
                          <button
                            key={r.student_id}
                            type="button"
                            onClick={() => {
                              setCancelError(null);
                              dispatch(cancelRegistration({ eventId: id, studentId: r.student_id })).then((result) => {
                                if (cancelRegistration.fulfilled.match(result)) {
                                  dispatch(fetchEventById(id));
                                  dispatch(fetchMyEvents());
                                } else if (cancelRegistration.rejected.match(result)) {
                                  setCancelError(result.payload || 'Failed to cancel');
                                }
                              });
                            }}
                            className="flex-1 px-6 py-3 rounded-lg font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50 transition-colors"
                          >
                            Cancel {firstName}'s Registration
                          </button>
                        );
                      })
                    ) : isParent ? (
                      <button
                        type="button"
                        onClick={handleCancelClick}
                        className="flex-1 px-6 py-3 rounded-lg font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50 transition-colors"
                      >
                        Cancel a child's registration
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCancelClick}
                        className="flex-1 px-6 py-3 rounded-lg font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50 transition-colors"
                      >
                        Cancel My Registration
                      </button>
                    )
                  )}
                </>
              ) : (
                <button 
                  onClick={handleRegister}
                  disabled={currentEvent.max_registrations && currentEvent.current_registrations >= currentEvent.max_registrations}
                  className={`w-full px-6 py-3 rounded-lg font-semibold transition-colors ${
                    currentEvent.max_registrations && currentEvent.current_registrations >= currentEvent.max_registrations
                      ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {currentEvent.max_registrations && currentEvent.current_registrations >= currentEvent.max_registrations
                    ? 'Event Full - Registration Closed'
                    : isParent
                    ? 'Register a Child for this Event'
                    : 'Register for this Event'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      
      {showCancelChildModal && (
        <ChildSelectionModal
          isOpen={showCancelChildModal}
          onClose={() => { setShowCancelChildModal(false); setCancelError(null); }}
          onSelect={handleCancelChildSelect}
          eventId={id}
          title="Select child to cancel registration"
        />
      )}
      {showChildModal && (
        <ChildSelectionModal
          isOpen={showChildModal}
          onClose={() => setShowChildModal(false)}
          onSelect={handleChildSelect}
          eventId={id}
        />
      )}

      {showRegistrationsModal && (
        <RegistrationsModal
          eventId={id}
          eventTitle={currentEvent.title}
          isOpen={showRegistrationsModal}
          onClose={() => setShowRegistrationsModal(false)}
        />
      )}
    </div>
  );
};

export default EventDetailPage;
