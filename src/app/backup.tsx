import { useState } from 'react';
import { Alert, View, StyleSheet, Text } from 'react-native';

import BackupScreen from '../screens/Backup';

export default function BackupRoute() {
  return <BackupScreen />;
};

export const config = {
  requiresAuth: false,
};