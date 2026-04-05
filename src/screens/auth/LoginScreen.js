import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ImageBackground,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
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

const { width, height } = Dimensions.get("window");

/* ---------------- VALIDATION ---------------- */
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LoginScreen = ({ navigation }) => {
  const dispatch = useDispatch();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [accountCheckLoading, setAccountCheckLoading] = useState(false);
  const [accountCheckText, setAccountCheckText] = useState("");
  const [accountCheckKind, setAccountCheckKind] = useState("neutral");
  const [lastCheckedEmail, setLastCheckedEmail] = useState("");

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

  const errors = getErrors();
  const isFormValid = Object.keys(errors).length === 0;

  const parseAccountStatus = (res) => {
    const success = res?.success === true;
    const accountExists = res?.accountExists !== false;
    const isLocked = res?.isLocked === true;
    const message = (res?.message || res?.Message || "").toString().trim();

    if (!success) {
      return { ok: false, title: "Account Error", message: message || "Failed to verify account", kind: "error" };
    }
    if (!accountExists) {
      return { ok: false, title: "Account Error", message: "Account does not exist", kind: "error" };
    }
    if (isLocked) {
      return { ok: false, title: "Account Locked", message: "Your account is currently locked", kind: "error" };
    }
    return { ok: true, title: "", message: "Account verified", kind: "success" };
  };

  const checkAccountStatus = async (rawEmail) => {
    const trimmed = (rawEmail ?? "").toString().trim();
    if (!trimmed || !emailRegex.test(trimmed)) return null;
    if (accountCheckLoading) return null;
    if (lastCheckedEmail === trimmed && accountCheckText) return { ok: accountCheckKind === "success" };

    try {
      setAccountCheckLoading(true);
      const res = await checkAccountStatusApi(trimmed);
      const parsed = parseAccountStatus(res);
      setLastCheckedEmail(trimmed);
      setAccountCheckKind(parsed.kind);
      setAccountCheckText(parsed.message);
      return parsed;
    } catch (e) {
      setLastCheckedEmail(trimmed);
      setAccountCheckKind("neutral");
      setAccountCheckText("Account status unavailable");
      return null;
    } finally {
      setAccountCheckLoading(false);
    }
  };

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

      const trimmedEmail = email.trim();
      const status = await checkAccountStatus(trimmedEmail);
      if (status && status.ok === false) {
        showError(status.title, status.message);
        return;
      }

      // CORRECT API CALL
      const res = await loginApi(trimmedEmail, password.trim());
      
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

      showSuccess("Login Successful", "Welcome back!");
      setToken(sessionToken);
      setUserInfo(finalUserInfo);
      setModules(drawerModules);

    } catch (error) {
      console.log("LOGIN ERROR:", error);
      showError("Login Failed", error.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  /* ---------------- UI ---------------- */
  return (
    <ImageBackground
      source={require("../../assets/images/tollPlaza.jpg")}
      style={styles.backgroundImage}
    >
      <View style={styles.overlay} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.container}
      >
        <View style={styles.content}>
          <Image
            source={require("../../assets/images/vrsiis.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.title}>Welcome to ATMS</Text>
          <Text style={styles.subtitle}>Login to continue</Text>

          {/* EMAIL */}
          <View style={styles.inputWrapper}>
            <View style={[
              styles.inputContainer,
              submitted && errors.email && styles.errorBorder
            ]}>
              <Icon name="mail-outline" size={20} color="rgba(255,255,255,0.7)" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Email Address"
                placeholderTextColor="rgba(255,255,255,0.5)"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                editable={!loading}
                onChangeText={(v) => {
                  setEmail(v);
                  const trimmed = (v ?? "").toString().trim();
                  if (!trimmed || trimmed !== lastCheckedEmail) {
                    setAccountCheckText("");
                    setAccountCheckKind("neutral");
                  }
                }}
                onBlur={() => checkAccountStatus(email)}
              />
            </View>
            {accountCheckLoading ? (
              <Text style={styles.accountStatusNeutral}>Checking account…</Text>
            ) : accountCheckText ? (
              <Text
                style={
                  accountCheckKind === "success"
                    ? styles.accountStatusSuccess
                    : accountCheckKind === "error"
                      ? styles.accountStatusError
                      : styles.accountStatusNeutral
                }
              >
                {accountCheckText}
              </Text>
            ) : null}
            {submitted && errors.email && (
              <Text style={styles.errorText}>{errors.email}</Text>
            )}
          </View>

          {/* PASSWORD */}
          <View style={styles.inputWrapper}>
            <View
              style={[
                styles.inputContainer,
                submitted && errors.password && styles.errorBorder
              ]}
            >
              <Icon name="lock-closed-outline" size={20} color="rgba(255,255,255,0.7)" style={styles.inputIcon} />
              <TextInput
                style={styles.passwordInput}
                placeholder="Password"
                placeholderTextColor="rgba(255,255,255,0.5)"
                secureTextEntry={!showPassword}
                value={password}
                editable={!loading}
                onChangeText={setPassword}
              />
              <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                <Icon
                  name={showPassword ? "eye" : "eye-off"}
                  size={20}
                  color="rgba(255,255,255,0.7)"
                />
              </TouchableOpacity>
            </View>
            {submitted && errors.password && (
              <Text style={styles.errorText}>{errors.password}</Text>
            )}
          </View>

          {/* BUTTON */}
          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>SIGN IN</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <Toast />
    </ImageBackground>
  );
};

export default LoginScreen;

/* ---------------- STYLES ---------------- */
const styles = StyleSheet.create({
  backgroundImage: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.45)", // Modern dark overlay
  },
  container: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  content: {
    width: "100%",
    alignSelf: "center",
  },
  logo: {
    width: 100,
    height: 100,
    alignSelf: "center",
    marginBottom: 20,
    // Add a slight glow effect if possible, otherwise just clean
  },
  title: {
    fontSize: 28,
    color: "#FFFFFF",
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 15,
    color: "rgba(255,255,255,0.7)",
    marginTop: 4,
    marginBottom: 40,
    textAlign: "center",
    fontWeight: "500",
  },
  inputWrapper: {
    marginBottom: 20,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.12)", // Frosted glass look
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 18,
    height: 60, // Taller inputs for better touch target and look
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "500",
  },
  passwordInput: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "500",
  },
  errorBorder: {
    borderColor: "#ef4444",
    backgroundColor: "rgba(239, 68, 68, 0.1)",
  },
  errorText: {
    color: "#fca5a5",
    fontSize: 12,
    marginTop: 6,
    marginLeft: 4,
    fontWeight: "600",
  },
  accountStatusSuccess: {
    color: "#4ade80",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 6,
    fontWeight: "600",
  },
  accountStatusError: {
    color: "#fca5a5",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 6,
    fontWeight: "600",
  },
  accountStatusNeutral: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 6,
  },
  button: {
    backgroundColor: "#2563eb", // Vibrant modern blue
    height: 60,
    borderRadius: 16,
    marginTop: 15,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  buttonDisabled: {
    opacity: 0.6,
    backgroundColor: "#1d4ed8",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
});





// import React, { useState } from "react";
// import {
//   View,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   StyleSheet,
//   ActivityIndicator
// } from "react-native";
// import Icon from "react-native-vector-icons/Ionicons";
// import Toast from "react-native-toast-message";
// import { useDispatch } from "react-redux";

// import COLORS from "../../theme/colors";
// import { showSuccess, showError } from "../../utils/toast";

// import { loginApi, checkAccountStatusApi } from "../../api/auth.api";
// import { normalizeModules } from "../../utils/normalizeModules";
// import { setCredentials } from "../../features/auth/authSlice";
// import { setToken, setUserInfo, setModules } from "../../utils/storage";

// /* ---------------- VALIDATION ---------------- */
// const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// const LoginScreen = ({ navigation }) => {
//   const dispatch = useDispatch();

//   const [email, setEmail] = useState("");
//   const [password, setPassword] = useState("");
//   const [showPassword, setShowPassword] = useState(false);
//   const [submitted, setSubmitted] = useState(false);
//   const [loading, setLoading] = useState(false);
//   const [accountStatus, setAccountStatus] = useState(null);

//   const getErrors = () => {
//     let errs = {};
//     const trimmedEmail = email.trim();

//     if (!trimmedEmail) {
//       errs.email = "Email is required";
//     } else if (!emailRegex.test(trimmedEmail)) {
//       errs.email = "Enter a valid email";
//     }

//     if (!password) {
//       errs.password = "Password is required";
//     }

//     return errs;
//   };

//   const handleCheckAccount = async () => {
//     const trimmedEmail = email.trim();
//     if (!trimmedEmail || !emailRegex.test(trimmedEmail)) return;

//     try {
//       const res = await checkAccountStatusApi(trimmedEmail);
//       console.log("Account Status:", res);
//       setAccountStatus(res);

//       if (!res.success) {
//         showError("Account Error", res.message || "Failed to verify account");
//       } else if (!res.accountExists) {
//         showError("Account Error", "Account does not exist");
//       } else if (res.isLocked) {
//         showError("Account Locked", "Your account is currently locked");
//       }
//     } catch (error) {
//       console.error("Check Account Status Failed", error);
//       // Only show error if it's not a cancellation/trivial error
//       showError("Check Failed", error.message || "Could not verify account status");
//     }
//   };

//   const errors = getErrors();
//   const isFormValid = Object.keys(errors).length === 0;

//   /* ---------------- LOGIN ---------------- */
//   const handleLogin = async () => {
//     setSubmitted(true);

//     if (!isFormValid) {
//       showError("Login Failed", "Please fix the errors");
//       return;
//     }

//     if (loading) return;

//     try {
//       setLoading(true);

//       // CORRECT API CALL
//       const res = await loginApi(email.trim(), password.trim());
      
//       console.log("LOGIN RESPONSE:", JSON.stringify(res, null, 2));

//       if (!res?.success) {
//         showError("Login Failed", res?.message || "Invalid credentials");
//         return;
//       }

//       // Extract token with fallbacks
//       const sessionToken = res.sessionToken || res.token || res.Token || res.accessToken;

//       // If we don't have a token, but OTP is required, that's expected for this flow
//       if (!sessionToken && !res.requiresOtp) {
//         console.error("NO TOKEN AND NO OTP REQUIREMENT:", res);
//         showError("Login Error", "No session token received from server");
//         return;
//       }

//       if (res.requiresOtp) {
//         showSuccess("Credentials Verified", "Please verify OTP sent to your email");
//         navigation.navigate("OtpVerification", { 
//           token: sessionToken, 
//           userInfo: res.userInfo || res.UserInfo, 
//           userId: res.userId || res.UserId || res.UserID, // Handle various casing
//           email: res.email || res.Email
//         });
//         return;
//       }
      
//       // If no OTP required, we MUST have a token
//       if (!sessionToken) {
//           showError("Login Error", "No session token received");
//           return;
//       }

//       // --- LOGIN SUCCESS (No OTP) ---
//       const modulesList = res.modules || res.Modules || [];
//       const drawerModules = normalizeModules(modulesList);
//       const finalUserInfo = res.userInfo || res.UserInfo || { email: email.trim() };

//       dispatch(
//         setCredentials({
//           user: finalUserInfo,
//           token: sessionToken,
//           modules: drawerModules,
//         })
//       );

//       await setToken(sessionToken);
//       await setUserInfo(finalUserInfo);
//       await setModules(drawerModules);

//       showSuccess("Login Successful", "Welcome back!");

//     } catch (error) {
//       console.log("LOGIN ERROR:", error);
//       showError("Login Failed", error.message || "Something went wrong");
//     } finally {
//       setLoading(false);
//     }
//   };

//   /* ---------------- UI ---------------- */
//   return (
//     <View style={styles.container}>
//       <Text style={styles.title}>Welcome Back</Text>
//       <Text style={styles.subtitle}>Login to continue</Text>

//       {/* EMAIL */}
//       <TextInput
//         style={[
//           styles.input,
//           submitted && errors.email && styles.errorBorder
//         ]}
//         placeholder="Email"
//         placeholderTextColor={COLORS.textSecondary}
//         keyboardType="email-address"
//         autoCapitalize="none"
//         value={email}
//         editable={!loading}
//         onChangeText={setEmail}
//         onBlur={handleCheckAccount}
//       />
//       {submitted && errors.email && (
//         <Text style={styles.errorText}>{errors.email}</Text>
//       )}

//       {/* PASSWORD */}
//       <View
//         style={[
//           styles.passwordContainer,
//           submitted && errors.password && styles.errorBorder
//         ]}
//       >
//         <TextInput
//           style={styles.passwordInput}
//           placeholder="Password"
//           placeholderTextColor={COLORS.textSecondary}
//           secureTextEntry={!showPassword}
//           value={password}
//           editable={!loading}
//           onChangeText={setPassword}
//         />
//         <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
//           <Icon
//             name={showPassword ? "eye" : "eye-off"}
//             size={22}
//             color={COLORS.textSecondary}
//           />
//         </TouchableOpacity>
//       </View>
//       {submitted && errors.password && (
//         <Text style={styles.errorText}>{errors.password}</Text>
//       )}

//       {/* BUTTON */}
//       <TouchableOpacity
//         style={[styles.button, loading && { opacity: 0.7 }]}
//         onPress={handleLogin}
//         disabled={loading}
//       >
//         {loading ? (
//           <ActivityIndicator color="#fff" />
//         ) : (
//           <Text style={styles.buttonText}>LOGIN</Text>
//         )}
//       </TouchableOpacity>

//       <Toast />
//     </View>
//   );
// };

// export default LoginScreen;

// /* ---------------- STYLES (SAME AS YOURS) ---------------- */
// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//     justifyContent: "center",
//     paddingHorizontal: 30
//   },
//   title: {
//     fontSize: 28,
//     color: COLORS.chartBlue,
//     fontWeight: "bold",
//     textAlign: "center"
//   },
//   subtitle: {
//     fontSize: 16,
//     color: COLORS.textSecondary,
//     marginBottom: 30,
//     textAlign: "center"
//   },
//   input: {
//     backgroundColor: COLORS.surface,
//     color: COLORS.textPrimary,
//     padding: 12,
//     borderRadius: 10,
//     borderWidth: 1,
//     borderColor: COLORS.surface,
//     marginVertical: 8
//   },
//   passwordContainer: {
//     flexDirection: "row",
//     alignItems: "center",
//     backgroundColor: COLORS.surface,
//     borderRadius: 10,
//     borderWidth: 1,
//     borderColor: COLORS.surface,
//     paddingHorizontal: 12,
//     marginVertical: 8
//   },
//   passwordInput: {
//     flex: 1,
//     color: COLORS.textPrimary,
//     paddingVertical: 12
//   },
//   errorBorder: {
//     borderColor: COLORS.danger
//   },
//   errorText: {
//     color: COLORS.danger,
//     fontSize: 13,
//     marginLeft: 5
//   },
//   button: {
//     backgroundColor: COLORS.primary,
//     paddingVertical: 14,
//     borderRadius: 10,
//     marginTop: 20,
//     alignItems: "center"
//   },
//   buttonText: {
//     color: COLORS.textPrimary,
//     fontSize: 18,
//     fontWeight: "bold"
//   }
// });
