import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  user: null,
  token: null,
  modules: [],
  isLoggedIn: false,
  licenseStatus: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      const { user, token, modules } = action.payload;
      state.user = user;
      state.token = token;
      state.modules = modules;
      state.isLoggedIn = true;
    },
    setLicenseStatus: (state, action) => {
      state.licenseStatus = action.payload;
    },
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.modules = [];
      state.isLoggedIn = false;
      state.licenseStatus = null;
    }
  }
});

export const { setCredentials, setLicenseStatus, logout } = authSlice.actions;
export default authSlice.reducer;
