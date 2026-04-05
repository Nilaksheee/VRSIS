import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator
} from "react-native";
import Icon from "react-native-vector-icons/Ionicons";
import Toast from "react-native-toast-message";
import { useDispatch } from "react-redux";

import COLORS from "../../theme/colors";
import { showSuccess, showError } from "../../utils/toast";

import { loginApi, checkAccountStatusApi } from "../../api/auth.api";
import { normalizeModules } from "../../utils/normalizeModules";
import { setCredentials } from "../../features/auth/authSlice";
import { setToken, setUserInfo, setModules } from "../../utils/storage";

/* ---------------- VALIDATION ---------------- */
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LoginScreen = ({ navigation }) => {
  const dispatch = useDispatch();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [accountStatus, setAccountStatus] = useState(null);

  const getErrors = () => {
    let errs = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errs.email = "Email is required";
    } else if (!emailRegex.test(trimmedEmail)) {
      errs.email = "Enter a valid email";
    }

    if (!password) {
      errs.password = "Password is required";
    }

    return errs;
  };

  const handleCheckAccount = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) return;

    try {
      const res = await checkAccountStatusApi(trimmedEmail);
      console.log("Account Status:", res);
      setAccountStatus(res);

      if (!res.success) {
        showError("Account Error", res.message || "Failed to verify account");
      } else if (!res.accountExists) {
        showError("Account Error", "Account does not exist");
      } else if (res.isLocked) {
        showError("Account Locked", "Your account is currently locked");
      }
    } catch (error) {
      console.error("Check Account Status Failed", error);
      // Only show error if it's not a cancellation/trivial error
      showError("Check Failed", error.message || "Could not verify account status");
    }
  };

  const errors = getErrors();
  const isFormValid = Object.keys(errors).length === 0;

  /* ---------------- LOGIN ---------------- */
  const handleLogin = async () => {
    setSubmitted(true);

    if (!isFormValid) {
      showError("Login Failed", "Please fix the errors");
      return;
    }

    if (loading) return;

    try {
      setLoading(true);

      // CORRECT API CALL
      const res = await loginApi(email.trim(), password.trim());
      
      console.log("LOGIN RESPONSE:", JSON.stringify(res, null, 2));

      if (!res?.success) {
        showError("Login Failed", res?.message || "Invalid credentials");
        return;
      }

      // Extract token with fallbacks
      const sessionToken = res.sessionToken || res.token || res.Token || res.accessToken;

      // If we don't have a token, but OTP is required, that's expected for this flow
      if (!sessionToken && !res.requiresOtp) {
        console.error("NO TOKEN AND NO OTP REQUIREMENT:", res);
        showError("Login Error", "No session token received from server");
        return;
      }

      if (res.requiresOtp) {
        showSuccess("Credentials Verified", "Please verify OTP sent to your email");
        navigation.navigate("OtpVerification", { 
          token: sessionToken, 
          userInfo: res.userInfo || res.UserInfo, 
          userId: res.userId || res.UserId || res.UserID, // Handle various casing
          email: res.email || res.Email
        });
        return;
      }
      
      // If no OTP required, we MUST have a token
      if (!sessionToken) {
          showError("Login Error", "No session token received");
          return;
      }

      // --- LOGIN SUCCESS (No OTP) ---
      const modulesList = res.modules || res.Modules || [];
      const drawerModules = normalizeModules(modulesList);
      const finalUserInfo = res.userInfo || res.UserInfo || { email: email.trim() };

      dispatch(
        setCredentials({
          user: finalUserInfo,
          token: sessionToken,
          modules: drawerModules,
        })
      );

      await setToken(sessionToken);
      await setUserInfo(finalUserInfo);
      await setModules(drawerModules);

      showSuccess("Login Successful", "Welcome back!");

    } catch (error) {
      console.log("LOGIN ERROR:", error);
      showError("Login Failed", error.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  /* ---------------- UI ---------------- */
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome Back</Text>
      <Text style={styles.subtitle}>Login to continue</Text>

      {/* EMAIL */}
      <TextInput
        style={[
          styles.input,
          submitted && errors.email && styles.errorBorder
        ]}
        placeholder="Email"
        placeholderTextColor={COLORS.textSecondary}
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        editable={!loading}
        onChangeText={setEmail}
        onBlur={handleCheckAccount}
      />
      {submitted && errors.email && (
        <Text style={styles.errorText}>{errors.email}</Text>
      )}

      {/* PASSWORD */}
      <View
        style={[
          styles.passwordContainer,
          submitted && errors.password && styles.errorBorder
        ]}
      >
        <TextInput
          style={styles.passwordInput}
          placeholder="Password"
          placeholderTextColor={COLORS.textSecondary}
          secureTextEntry={!showPassword}
          value={password}
          editable={!loading}
          onChangeText={setPassword}
        />
        <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
          <Icon
            name={showPassword ? "eye" : "eye-off"}
            size={22}
            color={COLORS.textSecondary}
          />
        </TouchableOpacity>
      </View>
      {submitted && errors.password && (
        <Text style={styles.errorText}>{errors.password}</Text>
      )}

      {/* BUTTON */}
      <TouchableOpacity
        style={[styles.button, loading && { opacity: 0.7 }]}
        onPress={handleLogin}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>LOGIN</Text>
        )}
      </TouchableOpacity>

      <Toast />
    </View>
  );
};

export default LoginScreen;

/* ---------------- STYLES (SAME AS YOURS) ---------------- */
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    paddingHorizontal: 30
  },
  title: {
    fontSize: 28,
    color: COLORS.chartBlue,
    fontWeight: "bold",
    textAlign: "center"
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
    marginBottom: 30,
    textAlign: "center"
  },
  input: {
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.surface,
    marginVertical: 8
  },
  passwordContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.surface,
    paddingHorizontal: 12,
    marginVertical: 8
  },
  passwordInput: {
    flex: 1,
    color: COLORS.textPrimary,
    paddingVertical: 12
  },
  errorBorder: {
    borderColor: COLORS.danger
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    marginLeft: 5
  },
  button: {
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 10,
    marginTop: 20,
    alignItems: "center"
  },
  buttonText: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: "bold"
  }
});
