import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import DashboardScreen from "../screens/dashboard/DashboardScreen";
import MapScreen from "../screens/dashboard/MapScreen";
import LiveViewScreen from "../screens/dashboard/LiveViewScreen";
import IncidentFromScreenshotScreen from "../screens/dashboard/IncidentFromScreenshotScreen";
import AnprDashboardScreen from "../screens/dashboard/AnprDashboardScreen";

const Stack = createNativeStackNavigator();

const MainNavigator = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {/* Set MapScreen as the first screen to redirect there after login */}
      <Stack.Screen name="Map" component={MapScreen} />
      <Stack.Screen name="LiveView" component={LiveViewScreen} />
      <Stack.Screen name="IncidentFromScreenshot" component={IncidentFromScreenshotScreen} />
      <Stack.Screen name="Dashboard" component={DashboardScreen} />
      <Stack.Screen name="Anpr" component={AnprDashboardScreen} />
    </Stack.Navigator>
  );
};

export default MainNavigator;
