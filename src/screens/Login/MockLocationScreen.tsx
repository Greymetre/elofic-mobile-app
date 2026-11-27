import React, { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View } from 'react-native';
import FastImage from 'react-native-fast-image';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import AppText from '../../components/AppText/AppText';
import { colors } from '../../utils/Colors';
import { checkMockLocation } from '../../utils/Location/mockLocationGuard';
import { styles } from './styles';

const MockLocationScreen = () => {
  const [checking, setChecking] = useState(false);
  const [stillMocked, setStillMocked] = useState(false);

  const handleRetry = async () => {
    setChecking(true);
    try {
      // Routes leaves this screen automatically once a real location is read.
      setStillMocked(await checkMockLocation());
    } finally {
      setChecking(false);
    }
  };

  const openDeveloperOptions = async () => {
    try {
      await Linking.sendIntent('android.settings.APPLICATION_DEVELOPMENT_SETTINGS');
    } catch {
      Linking.openSettings();
    }
  };

  return (
    <View style={styles.container}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        bottomOffset={50}
      >
        <View style={[styles.logoView, styles.center]}>
          <FastImage
            style={styles.logo}
            resizeMode="contain"
            source={require('../../assets/images/FieldKonnectLogo.png')}
          />
        </View>

        <View style={[styles.container, styles.subContainer]}>
          <AppText color="#111111" family="InterSemiBold" align="center" size={26}>
            Fake Location Detected
          </AppText>
          <View style={{ height: 12 }} />
          <AppText color="#515151" family="InterRegular" align="center" size={16} lineHeight={27}>
            FieldKonnect cannot be used while a mock / fake GPS location app is active.
            {'\n\n'}
            Please uninstall or turn off the fake location app
            {Platform.OS === 'android' ? ', and in Developer Options set "Select mock location app" to "Nothing",' : ''}
            {' '}then tap Try Again.
          </AppText>
          {stillMocked && !checking ? (
            <>
              <View style={{ height: 16 }} />
              <AppText color="#D32F2F" family="InterRegular" align="center" size={14}>
                Fake location is still active.
              </AppText>
            </>
          ) : null}
          <View style={{ height: 32 }} />
          <Pressable
            style={[styles.buttonView, { backgroundColor: colors.blue, alignSelf: 'center', width: '80%' }]}
            onPress={handleRetry}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator color="white" />
            ) : (
              <AppText color="white" family="InterBold" size={16}>Try Again</AppText>
            )}
          </Pressable>
          {Platform.OS === 'android' ? (
            <>
              <View style={{ height: 16 }} />
              <Pressable style={{ alignSelf: 'center', padding: 8 }} onPress={openDeveloperOptions}>
                <AppText color={colors.blue} family="InterSemiBold" size={15}>Open Developer Options</AppText>
              </Pressable>
            </>
          ) : null}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
};

export default MockLocationScreen;
