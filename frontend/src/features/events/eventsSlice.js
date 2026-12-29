import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { fetchMyEvents } from '../dashboard/dashboardSlice';
import { logout, setCurrentTenant } from '../auth/authSlice';
import { getApiUrl, getApiHeaders, getTenantSlug } from '../../api/client';

const EVENTS_STALE_MS = 2 * 60 * 1000; // 2 minutes
let eventsFetchInFlight = false;

export const fetchEvents = createAsyncThunk(
  'events/fetchEvents',
  async (_, { getState, dispatch, rejectWithValue }) => {
    const state = getState();
    const { events, lastFetchedAt, lastFetchedTenant } = state.events || {};
    const token = state.auth?.token;
    const currentTenant = getTenantSlug();
    // Dedupe: only guard concurrent in-flight request (do NOT check loading: pending is dispatched before this runs, so loading is always true here)
    if (eventsFetchInFlight) return { list: events || [], tenant: currentTenant, skipUpdate: true };
    // Use cache only if same tenant and not stale; skip reducer update to avoid re-render loops
    const cacheValid = Array.isArray(events) && events.length >= 0 && lastFetchedTenant === currentTenant &&
      lastFetchedAt && Date.now() - lastFetchedAt < EVENTS_STALE_MS;
    if (cacheValid) return { list: events, tenant: currentTenant, skipUpdate: true };
    eventsFetchInFlight = true;
    const EVENTS_FETCH_TIMEOUT_MS = 15000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), EVENTS_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(getApiUrl('/events/'), {
        headers: getApiHeaders(token),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (response.status === 401) {
        dispatch(logout());
        return rejectWithValue('Session expired. Please log in again.');
      }
      if (!response.ok) {
        throw new Error('Failed to fetch events');
      }
      const data = await response.json();
      return { list: data || [], tenant: currentTenant };
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        return rejectWithValue('Request timed out. The server may be slow or unavailable.');
      }
      return rejectWithValue(error.message || 'Failed to load events');
    } finally {
      eventsFetchInFlight = false;
    }
  },
  // Events are only for logged-in people of the school
  { condition: (_, { getState }) => Boolean(getState().auth?.token) }
);

export const fetchEventById = createAsyncThunk(
  'events/fetchEventById',
  async (eventId, { getState, rejectWithValue }) => {
    const token = getState().auth?.token;
    try {
      const response = await fetch(getApiUrl(`/events/${eventId}`), { headers: getApiHeaders(token) });
      if (!response.ok) {
        throw new Error('Event not found');
      }
      const data = await response.json();
      return data;
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to load event');
    }
  }
);

export const registerForEvent = createAsyncThunk(
  'events/registerForEvent',
  async ({ eventId, studentId = null }, { getState, rejectWithValue }) => {
    try {
      const { token } = getState().auth;
      if (!token) {
        return rejectWithValue('Please login to register for events');
      }

      if (!eventId) {
        return rejectWithValue('Event ID is required');
      }

      // For parents, always send student_id in body; for students, send empty object
      const body = studentId ? { student_id: studentId } : {};

      const response = await fetch(getApiUrl(`/users/events/${eventId}/register`), {
        method: 'POST',
        headers: { ...getApiHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: 'Registration failed' }));
        const errorMessage = errorData.detail || 'Failed to register for event';
        
        // If already registered, treat it as success and return the event ID
        if (response.status === 400 && errorMessage.includes('already registered')) {
          return eventId; // Return event ID so it gets added to registeredEvents
        }
        
        return rejectWithValue(errorMessage);
      }

      const data = await response.json();
      return data.event_id || eventId;
    } catch (error) {
      if (error.name === 'TypeError' && error.message.includes('fetch')) {
        return rejectWithValue('Unable to connect to server. Please check your connection.');
      }
      return rejectWithValue(error.message || 'Failed to register for event');
    }
  }
);

export const fetchEventRegistrations = createAsyncThunk(
  'events/fetchEventRegistrations',
  async ({ eventId, limit = 50, offset = 0 }, { getState, rejectWithValue }) => {
    try {
      const { token } = getState().auth;
      if (!token) {
        return rejectWithValue('Authentication required');
      }

      const response = await fetch(getApiUrl(`/events/${eventId}/registrations?limit=${limit}&offset=${offset}`), {
        headers: getApiHeaders(token),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to fetch registrations' }));
        throw new Error(errorData.detail || `Failed to fetch registrations: ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to load registrations');
    }
  }
);

export const cancelRegistration = createAsyncThunk(
  'events/cancelRegistration',
  async ({ eventId, studentId = null }, { getState, rejectWithValue }) => {
    try {
      const { token } = getState().auth;
      if (!token) return rejectWithValue('Please login to cancel');
      const body = studentId ? JSON.stringify({ student_id: studentId }) : undefined;
      const response = await fetch(getApiUrl(`/users/events/${eventId}/register`), {
        method: 'DELETE',
        headers: { ...getApiHeaders(token), ...(body && { 'Content-Type': 'application/json' }) },
        ...(body && { body }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to cancel registration');
      }
      return eventId;
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to cancel');
    }
  }
);

const initialState = {
  events: [],
  lastFetchedAt: null,
  lastFetchedTenant: null,
  currentEvent: null,
  registeredEvents: [],
  currentEventRegistrations: {
    data: [],
    total: 0,
    loading: false,
    error: null,
  },
  loading: false,
  error: null,
};

const eventsSlice = createSlice({
  name: 'events',
  initialState,
  reducers: {
    addEvent: (state, action) => {
      state.events.push(action.payload);
    },
    /** Clear events cache when tenant changes so next fetch uses new tenant */
    clearEventsCache: (state) => {
      state.events = [];
      state.lastFetchedAt = null;
      state.lastFetchedTenant = null;
      state.currentEvent = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchEvents.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchEvents.fulfilled, (state, action) => {
        const payload = action.payload;
        if (payload?.skipUpdate) return; // dedupe/cache return: do not touch state (avoids infinite dispatch loop)
        state.loading = false;
        const list = payload?.list ?? (Array.isArray(payload) ? payload : []);
        state.events = list;
        state.lastFetchedAt = Date.now();
        state.lastFetchedTenant = payload?.tenant ?? getTenantSlug();
      })
      .addCase(fetchEvents.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchEventById.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchEventById.fulfilled, (state, action) => {
        state.loading = false;
        state.currentEvent = action.payload;
      })
      .addCase(fetchEventById.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchMyEvents.fulfilled, (state, action) => {
        // Extract event IDs from the events array
        state.registeredEvents = action.payload ? action.payload.map(event => event.id) : [];
      })
      .addCase(registerForEvent.fulfilled, (state, action) => {
        // Add event ID to registeredEvents if not already present
        if (action.payload && !state.registeredEvents.includes(action.payload)) {
          state.registeredEvents.push(action.payload);
        }
        // Clear error on successful registration
        state.error = null;
      })
      .addCase(registerForEvent.rejected, (state, action) => {
        // Set error message for failed registration
        state.error = action.payload;
      })
      .addCase(fetchEventRegistrations.pending, (state) => {
        state.currentEventRegistrations.loading = true;
        state.currentEventRegistrations.error = null;
      })
      .addCase(fetchEventRegistrations.fulfilled, (state, action) => {
        state.currentEventRegistrations.loading = false;
        state.currentEventRegistrations.data = action.payload.registrations || [];
        state.currentEventRegistrations.total = action.payload.total || 0;
      })
      .addCase(fetchEventRegistrations.rejected, (state, action) => {
        state.currentEventRegistrations.loading = false;
        state.currentEventRegistrations.error = action.payload;
      })
      .addCase(cancelRegistration.fulfilled, (state, action) => {
        if (state.registeredEvents && action.payload) {
          state.registeredEvents = state.registeredEvents.filter((id) => id !== action.payload);
        }
        state.error = null;
      })
      .addCase(cancelRegistration.rejected, (state, action) => {
        state.error = action.payload;
      })
      .addCase(logout, (state) => {
        state.events = [];
        state.lastFetchedAt = null;
        state.lastFetchedTenant = null;
        state.currentEvent = null;
      })
      .addCase(setCurrentTenant, (state) => {
        state.events = [];
        state.lastFetchedAt = null;
        state.lastFetchedTenant = null;
        state.currentEvent = null;
      });
  },
});

export const { addEvent, clearEventsCache } = eventsSlice.actions;

export default eventsSlice.reducer;
