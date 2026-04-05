import { configureStore } from "@reduxjs/toolkit";
import authReducer from "../features/auth/authSlice";
import emergencyReducer from "../features/emergency/emergencySlice";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    emergency: emergencyReducer
  }
});
