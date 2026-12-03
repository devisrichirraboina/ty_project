import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';

import { SplashScreen } from '../screens/SplashScreen';
import { RoleSelectionScreen } from '../screens/RoleSelectionScreen';
import { ChildRegistrationScreen } from '../screens/ChildRegistrationScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { OTPScreen } from '../screens/OTPScreen';
import { ChildDashboardScreen } from '../screens/ChildDashboardScreen';
import { QuestionnaireScreen } from '../screens/QuestionnaireScreen';
import { ChatbotScreen } from '../screens/ChatbotScreen';
import { StressBustersScreen } from '../screens/StressBustersScreen';
import { BreatheWithMeScreen } from '../screens/BreatheWithMeScreen';
import { CalmMemoryScreen } from '../screens/CalmMemoryScreen';
import { ColorCalmScreen } from '../screens/ColorCalmScreen';
import { BubbleBreakScreen } from '../screens/BubbleBreakScreen';
import { ZenGardenScreen } from '../screens/ZenGardenScreen';
import { JournalScreen } from '../screens/JournalScreen';
import { FacialEmotionScreen } from '../screens/FacialEmotionScreen';

import { ParentDashboardScreen } from '../screens/ParentDashboardScreen';
import { CounselorDashboardScreen } from '../screens/CounselorDashboardScreen';
import { AdminDashboardScreen } from '../screens/AdminDashboardScreen';
import { ParentAuthScreen, CounselorAuthScreen } from '../screens/RoleAuthScreen';
import { StaffLoginScreen } from '../screens/StaffLoginScreen';
import { CounselorChatScreen } from '../screens/CounselorChatScreen';
import { withErrorBoundary } from '../components/ErrorBoundary';

const Stack = createStackNavigator();

export const AppNavigator = () => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        cardStyle: { flex: 1 },
      }}
      initialRouteName="Splash"
    >
      <Stack.Screen
        name="Splash"
        component={withErrorBoundary(SplashScreen, 'Splash')}
      />

      <Stack.Screen
        name="RoleSelection"
        component={withErrorBoundary(RoleSelectionScreen, 'RoleSelection')}
      />

      <Stack.Screen
        name="ChildRegistration"
        component={withErrorBoundary(ChildRegistrationScreen, 'ChildRegistration')}
      />

      <Stack.Screen
        name="ParentAuth"
        component={withErrorBoundary(ParentAuthScreen, 'ParentAuth')}
      />

      <Stack.Screen
        name="CounselorAuth"
        component={withErrorBoundary(CounselorAuthScreen, 'CounselorAuth')}
      />

      <Stack.Screen
        name="Login"
        component={withErrorBoundary(LoginScreen, 'Login')}
      />

      <Stack.Screen
        name="ChildLogin"
        component={withErrorBoundary(LoginScreen, 'ChildLogin')}
      />

      <Stack.Screen
        name="StaffLogin"
        component={withErrorBoundary(StaffLoginScreen, 'StaffLogin')}
      />

      <Stack.Screen
        name="OTP"
        component={withErrorBoundary(OTPScreen, 'OTP')}
      />

      <Stack.Screen
        name="ChildDashboard"
        component={withErrorBoundary(ChildDashboardScreen, 'ChildDashboard')}
      />

      <Stack.Screen
        name="ParentDashboard"
        component={withErrorBoundary(ParentDashboardScreen, 'ParentDashboard')}
      />

      <Stack.Screen
        name="CounselorDashboard"
        component={withErrorBoundary(CounselorDashboardScreen, 'CounselorDashboard')}
      />

      <Stack.Screen
        name="AdminDashboard"
        component={withErrorBoundary(AdminDashboardScreen, 'AdminDashboard')}
      />

      <Stack.Screen
        name="Questionnaire"
        component={withErrorBoundary(QuestionnaireScreen, 'Questionnaire')}
      />

      <Stack.Screen
        name="Chatbot"
        component={withErrorBoundary(ChatbotScreen, 'Chatbot')}
      />

      <Stack.Screen
        name="StressBusters"
        component={withErrorBoundary(StressBustersScreen, 'StressBusters')}
      />

      <Stack.Screen
        name="BreatheWithMe"
        component={withErrorBoundary(BreatheWithMeScreen, 'BreatheWithMe')}
      />

      <Stack.Screen
        name="CalmMemory"
        component={withErrorBoundary(CalmMemoryScreen, 'CalmMemory')}
      />

      <Stack.Screen
        name="ColorCalm"
        component={withErrorBoundary(ColorCalmScreen, 'ColorCalm')}
      />

      <Stack.Screen
        name="BubbleBreak"
        component={withErrorBoundary(BubbleBreakScreen, 'BubbleBreak')}
      />

      <Stack.Screen
        name="ZenGarden"
        component={withErrorBoundary(ZenGardenScreen, 'ZenGarden')}
      />

      <Stack.Screen
        name="Journal"
        component={withErrorBoundary(JournalScreen, 'Journal')}
      />

      <Stack.Screen
        name="CounselorChat"
        component={withErrorBoundary(CounselorChatScreen, 'CounselorChat')}
      />

      <Stack.Screen
        name="FacialEmotion"
        component={withErrorBoundary(FacialEmotionScreen, 'FacialEmotion')}
      />
    </Stack.Navigator>
  );
};