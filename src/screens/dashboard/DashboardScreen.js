import React from "react";
import { View, Text } from "react-native";
import { useSelector } from "react-redux";
import COLORS from "../../theme/colors";

const DashboardScreen = () => {
  const { user, licenseStatus } = useSelector(state => state.auth);

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      {licenseStatus && (licenseStatus.IsAboutToExpire || licenseStatus.IsExpired) && (
        <View style={{ backgroundColor: COLORS.danger, padding: 10, alignItems: 'center', width: '100%' }}>
          <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 16 }}>
             {licenseStatus.DaysRemaining} days left remaining
          </Text>
        </View>
      )}
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center"
        }}
      >
        <Text style={{ color: COLORS.textPrimary, fontSize: 22 }}>
          Welcome {user?.username}
        </Text>
      </View>
    </View>
  );
};

export default DashboardScreen;
