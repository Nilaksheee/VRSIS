import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import COLORS from "../../theme/colors";

const SplashScreen = () => {
  const [dots, setDots] = useState("");

  useEffect(() => {
    let count = 0;
    const interval = setInterval(() => {
      count = (count + 1) % 4;
      setDots(".".repeat(count));
    }, 400);

    return () => {
      clearInterval(interval);
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Advanced Traffic</Text>
      <Text style={styles.subtitle}>Management System</Text>
      <Text style={styles.loading}>{dots}</Text>
    </View>
  );
};

export default SplashScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center"
  },
  title: {
    fontSize: 30,
    fontWeight: "700",
    color: COLORS.accent
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
    marginTop: 6
  },
  loading: {
    fontSize: 40,
    color: COLORS.textPrimary,
    marginTop: 20,
    fontWeight: "bold"
  }
});
