import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator
} from "react-native";
import { useDispatch } from "react-redux";

import COLORS from "../../theme/colors";
import { showSuccess, showError } from "../../utils/toast";

import { validateOtpApi, resendOtpApi } from "../../api/auth.api";
import { normalizeModules } from "../../utils/normalizeModules";
import { setCredentials } from "../../features/auth/authSlice";
import { setToken, setUserInfo, setModules } from "../../utils/storage";

const OtpVerificationScreen = ({ route, navigation }) => {
  const dispatch = useDispatch();
  const { token, userInfo, userId, email } = route.params || {};

  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token && !userId) {
      showError("Error", "Session data missing. Please login again.");
      navigation.goBack();
    }
  }, [token, userId, navigation]);

  const handleVerify = async () => {
    if (!otp || otp.length < 4) {
      showError("Invalid OTP", "Please enter a valid OTP");
      return;
    }

    try {
      setLoading(true);
      const res = await validateOtpApi(otp, token, userId);

      if (!res) {
        throw new Error("Invalid response from server");
      }

      const modulesList = res.modules || res.Modules || [];
      const drawerModules = normalizeModules(modulesList);
      
      const finalUserInfo = res.userInfo || userInfo || { email: email, id: userId };
      
      const finalToken = res.sessionToken || res.token || res.Token || res.accessToken || token;

      if (!finalToken) {
          throw new Error("No session token received after verification");
      }

      dispatch(
        setCredentials({
          user: finalUserInfo,
          token: finalToken,
          modules: drawerModules
        })
      );

      await setToken(finalToken);
      await setUserInfo(finalUserInfo);
      await setModules(drawerModules);

      showSuccess("Success", "OTP Verified Successfully");

    } catch (error) {
      console.log("OTP VERIFY ERROR:", error);
      showError("Verification Failed", error.message || "Invalid OTP");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    try {
      setResending(true);
      await resendOtpApi(token, userId);
      showSuccess("OTP Sent", "A new OTP has been sent to your email.");
    } catch (error) {
      console.log("RESEND ERROR:", error);
      showError("Resend Failed", error.message || "Could not resend OTP");
    } finally {
      setResending(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.contentContainer}>
        <View style={styles.headerContainer}>
          <Text style={styles.title}>OTP Verification</Text>
          <Text style={styles.subtitle}>
            Enter the OTP sent to your registered email
          </Text>
        </View>

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder="Enter OTP"
            placeholderTextColor={COLORS.textSecondary}
            value={otp}
            onChangeText={setOtp}
            keyboardType="number-pad"
            maxLength={6}
            autoCapitalize="none"
          />
        </View>

        <TouchableOpacity
          style={styles.loginButton}
          onPress={handleVerify}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.loginButtonText}>Verify OTP</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.resendButton}
          onPress={handleResendOtp}
          disabled={resending || loading}
        >
          {resending ? (
             <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Text style={styles.resendButtonText}>Resend OTP</Text>
          )}
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          disabled={loading}
        >
          <Text style={styles.backButtonText}>Back to Login</Text>
        </TouchableOpacity>

      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    padding: 20,
  },
  contentContainer: {
    backgroundColor: COLORS.surface,
    padding: 30,
    borderRadius: 20,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
  },
  headerContainer: {
    alignItems: "center",
    marginBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: COLORS.primary,
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: "center",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.background,
    borderRadius: 12,
    marginBottom: 20,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    paddingVertical: 15,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  loginButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginBottom: 20,
  },
  loginButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
  },
  resendButton: {
    alignItems: 'center',
    padding: 10,
    marginBottom: 10
  },
  resendButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '600'
  },
  backButton: {
    alignItems: 'center',
    padding: 10
  },
  backButtonText: {
    color: COLORS.textSecondary,
    fontSize: 14
  }
});

export default OtpVerificationScreen;
