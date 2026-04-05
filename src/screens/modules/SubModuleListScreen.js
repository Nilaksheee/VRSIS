// import { createSlice } from '@reduxjs/toolkit';

// const getRawIdFromRaw = (raw) => {
//   if (!raw) return '';
//   const val =
//     raw?.TransactionId ||
//     raw?.transactionId ||
//     raw?.IncidentId ||
//     raw?.incidentId ||
//     raw?.EventId ||
//     raw?.eventId ||
//     raw?.ID ||
//     raw?.Id ||
//     raw?.id ||
//     '';
//   return String(val).trim();
// };

// const getString = (...values) => {
//   for (const v of values) {
//     if (typeof v === 'string' && v.trim()) return v.trim();
//     if (typeof v === 'number') return String(v);
//   }
//   return '';
// };

// const getNumber = (...values) => {
//   for (const v of values) {
//     const n = Number(v);
//     if (Number.isFinite(n)) return n;
//   }
//   return null;
// };

// const parsePriorityFromRaw = (raw) => {
//   const p = getNumber(raw?.EventPriority, raw?.eventPriority, raw?.Priority, raw?.priority);
//   if (p === 1 || p === 2 || p === 3) return p;
//   const s = getString(raw?.Priority, raw?.priority, raw?.PriorityName, raw?.priorityName).toLowerCase();
//   if (s.includes('high') || s.includes('critical') || s.includes('urgent')) return 1;
//   if (s.includes('medium') || s.includes('normal')) return 2;
//   if (s.includes('low')) return 3;
//   return null;
// };

// const mergeSafe = (base, next) => {
//   if (!base || typeof base !== 'object') return next || {};
//   if (!next || typeof next !== 'object') return base || {};
//   const out = { ...base };
//   for (const k of Object.keys(next)) {
//     const v = next[k];
//     if (v === null || v === undefined || v === '') continue;
//     if (typeof v === 'object' && !Array.isArray(v)) {
//       out[k] = mergeSafe(out[k], v);
//     } else {
//       out[k] = v;
//     }
//   }
//   return out;
// };

// const isEmergencyTypeId = (state, id) => {
//   if (!id) return false;
//   return (state.emergencyEventTypeIds || []).includes(Number(id));
// };

// const orderQueue = (queue) => {
//   if (!Array.isArray(queue)) return [];
//   const out = [...queue];
//   out.sort((a, b) => {
//     // Show latest event first (descending arrivedAt)
//     const tA = Number(a.arrivedAt) || 0;
//     const tB = Number(b.arrivedAt) || 0;
//     if (tA !== tB) return tB - tA;
    
//     // Fallback to priority if times are identical
//     const pA = Number(a.priority) || 3;
//     const pB = Number(b.priority) || 3;
//     return pA - pB;
//   });
//   return out;
// };

// const initialState = {
//   visible: false,
//   incident: null,
//   lastIncident: null,
//   lastPriorityOneIncident: null,
//   emergencyEventTypeIds: [],
//   openedAt: null,
//   incidentsQueue: [],
//   activeKind: null,
// };

// const emergencySlice = createSlice({
//   name: 'emergency',
//   initialState,
//   reducers: {
//     openEmergency: (state, action) => {
//       const MAX_STACK = 12;
//       const payload = action.payload || null;
//       if (!payload) return;

//       const raw = payload?.raw ?? payload;
//       const rawId = getRawIdFromRaw(raw);
//       const currEventTypeId = Number(payload?.eventTypeId) || getNumber(raw?.EventTypeId, raw?.eventTypeId, raw?.EventId, raw?.eventId);
      
//       const key = payload.key || `temp_${Date.now()}`;

//       // No duplicate check, always add the new event
//       console.log(`[openEmergency] Adding new event with key: ${key}`);

//       const wrap = {
//         ...payload,
//         key,
//         arrivedAt: Date.now(),
//         priority: payload.priority || parsePriorityFromRaw(raw) || 3,
//         isOverspeed: !!payload.isOverspeed,
//         showAmbulanceOnly: !!payload.showAmbulanceOnly, // Kept for legacy, but prefer showAmbulanceData
//         showAmbulanceData: !!payload.showAmbulanceData,
//         rawId,
//         raw: raw
//       };

//       const currentQueue = state.visible && state.incident ? state.incidentsQueue.filter(it => it.key !== state.incident.key) : state.incidentsQueue;
//       const sortedNewItems = orderQueue([...currentQueue, wrap]);

//       if (state.visible && state.incident) {
//         // Just add to queue behind the scenes, don't interrupt current modal!
//         // We keep the current incident at index 0 and append sorted others
//         state.incidentsQueue = [state.incident, ...sortedNewItems.filter(it => it.key !== state.incident.key)];
//       } else {
//         // No modal showing, set the best one
//         state.incidentsQueue = sortedNewItems;
//         state.incident = state.incidentsQueue[0];
//         state.visible = true;
//         state.openedAt = Date.now();
//       }

//       if (state.incidentsQueue.length > MAX_STACK) {
//         state.incidentsQueue = state.incidentsQueue.slice(0, MAX_STACK);
//       }

//       state.activeKind = state.incident?.isOverspeed ? 'overspeed' : 'incident';
//       state.lastIncident = wrap;
//       if (!wrap.isOverspeed && Number(wrap.priority) === 1) {
//         state.lastPriorityOneIncident = wrap;
//       }
//     },
//     showTopEmergency: (state) => {
//       if (state.incidentsQueue.length > 0) {
//         state.incident = state.incidentsQueue[0];
//         state.visible = true;
//         state.openedAt = Date.now();
//         state.activeKind = state.incident?.isOverspeed ? 'overspeed' : 'incident';
//       }
//     },
//     bringEmergencyToFront: (state, action) => {
//       const key = action.payload?.key;
//       if (!key) return;
//       const idx = state.incidentsQueue.findIndex(it => it.key === key);
//       if (idx >= 0) {
//         const [item] = state.incidentsQueue.splice(idx, 1);
//         state.incidentsQueue.unshift(item);
//         state.incident = item;
//         state.visible = true;
//       }
//     },
//     setEmergencyEventTypeIds: (state, action) => {
//       const ids = Array.isArray(action.payload) ? action.payload : [];
//       state.emergencyEventTypeIds = ids
//         .map((v) => Number(v))
//         .filter((n) => Number.isFinite(n) && n > 0);
//     },
//     closeEmergency: (state) => {
//       // 1. Remove the current top-most (latest) incident
//       if (state.incidentsQueue.length > 0) {
//         state.incidentsQueue.shift();
//       }
      
//       // 2. The next one in the queue (the previous one in time) becomes active
//       if (state.incidentsQueue.length > 0) {
//         state.incident = state.incidentsQueue[0];
//         state.visible = true;
//         state.openedAt = Date.now();
//         state.activeKind = state.incident?.isOverspeed ? 'overspeed' : 'incident';
//       } else {
//         state.incident = null;
//         state.visible = false;
//         state.activeKind = null;
//       }
//     },
//     showLastP1Facility: (state) => {
//       console.log('--- showLastP1Facility Action Triggered ---');
      
//       // 1. Check current incident first, then the queue
//       const candidates = state.incident ? [state.incident, ...state.incidentsQueue] : state.incidentsQueue;
      
//       // 2. Find the most recent P1 incident that has actual facility data
//       const lastP1 = candidates.find(it => {
//         const hasFac = it.raw?.Facility || it.raw?.facility;
//         return !it.isOverspeed && Number(it.priority) === 1 && hasFac;
//       }) || candidates.find(it => !it.isOverspeed && Number(it.priority) === 1); // Fallback to any P1

//       if (!lastP1) {
//         console.log('No P1 incident found to show facility for.');
//         return;
//       }

//       const raw = lastP1.raw;
//       const rawId = getRawIdFromRaw(raw);
//       if (!rawId) return;

//       const currEventTypeId = getNumber(raw?.EventTypeId, raw?.eventTypeId, raw?.EventId, raw?.eventId);
//       const key = `${rawId}_${currEventTypeId || '0'}_fac`;

//       // 3. Move to front or create new facility-only view
//       const existingIdx = state.incidentsQueue.findIndex(it => it.key === key);
//       if (existingIdx > -1) {
//         const [item] = state.incidentsQueue.splice(existingIdx, 1);
//         state.incidentsQueue.unshift(item);
//       } else {
//         const facilityPayload = {
//           ...lastP1,
//           key,
//           arrivedAt: Date.now(),
//           priority: 1,
//           isOverspeed: false,
//           showAmbulanceOnly: true,
//           showAmbulanceData: true,
//         };
//         state.incidentsQueue.unshift(facilityPayload);
//       }

//       state.incident = state.incidentsQueue[0];
//       state.visible = true;
//       state.openedAt = Date.now();
//       state.activeKind = 'incident';
//       console.log('Facility modal set as active.');
//     },
//   },
// });

// export const {
//   openEmergency,
//   closeEmergency,
//   setEmergencyEventTypeIds,
//   showTopEmergency,
//   bringEmergencyToFront,
//   showLastP1Facility,
// } = emergencySlice.actions;

// export default emergencySlice.reducer;