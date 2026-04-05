import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  visible: false,
  incident: null,
  lastIncident: null,
  emergencyEventTypeIds: [],
  openedAt: null,
};

const emergencySlice = createSlice({
  name: 'emergency',
  initialState,
  reducers: {
    openEmergency: (state, action) => {
      state.visible = true;
      state.incident = action.payload || null;
      state.lastIncident = action.payload || state.lastIncident;
      state.openedAt = Date.now();
    },
    setEmergencyEventTypeIds: (state, action) => {
      const ids = Array.isArray(action.payload) ? action.payload : [];
      state.emergencyEventTypeIds = ids
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0);
    },
    closeEmergency: (state) => {
      state.visible = false;
      state.openedAt = null;
    },
  },
});

export const { openEmergency, closeEmergency, setEmergencyEventTypeIds } = emergencySlice.actions;
export default emergencySlice.reducer;
