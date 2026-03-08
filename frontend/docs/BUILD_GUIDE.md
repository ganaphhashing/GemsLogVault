# GemsLogVault — Production Build Guide

## App Information
- **App Name:** GemsLogVault
- **Version:** 1.0.0
- **Build Number:** 1
- **Bundle ID (iOS):** com.gemslogvault.app
- **Package Name (Android):** com.gemslogvault.app

---

## Prerequisites

1. **Install EAS CLI:**
   ```bash
   npm install -g eas-cli
   ```

2. **Login to Expo:**
   ```bash
   eas login
   ```

3. **Configure EAS Project:**
   ```bash
   cd frontend
   eas build:configure
   ```

---

## Build Commands

### 1. Production AAB (Google Play Store)
```bash
cd frontend
eas build --platform android --profile production
```
**Output:** `app-release.aab` (Android App Bundle)
**Use:** Upload to Google Play Console

### 2. Universal APK (Multi-Device Testing)
```bash
cd frontend
eas build --platform android --profile production-apk
```
**Output:** `app-release.apk`
**Use:** Direct installation on any Android device

### 3. iOS Production Build
```bash
cd frontend
eas build --platform ios --profile production
```
**Output:** `GemsLogVault.ipa`
**Use:** Upload to App Store Connect

### 4. Build All Platforms
```bash
cd frontend
eas build --platform all --profile production
```

---

## Pre-Build Checklist

### Console.log Cleanup
All console.log statements should be stripped in production builds.
Add this to `babel.config.js` if needed:

```javascript
module.exports = function(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Strip console.log in production
      process.env.NODE_ENV === 'production' && ['transform-remove-console', { exclude: ['error', 'warn'] }]
    ].filter(Boolean),
  };
};
```

### Environment Verification
- [ ] `app.json` version is `1.0.0`
- [ ] `app.json` versionCode is `1`
- [ ] `eas.json` profiles are configured
- [ ] No hardcoded development URLs
- [ ] No test/mock data in production code

---

## Android-Specific Configuration

### Permissions (in app.json)
```json
"android": {
  "permissions": [
    "RECEIVE_BOOT_COMPLETED",    // Reschedule alarms after boot
    "VIBRATE",                    // Notification vibration
    "SCHEDULE_EXACT_ALARM",       // Precise alarm scheduling (Android 12+)
    "USE_EXACT_ALARM"             // Exact alarm permission (Android 14+)
  ]
}
```

### Notification Channels
- `gem-alarms`: HIGH importance (bypasses battery optimization)
- `overdue-reminders`: DEFAULT importance

---

## iOS-Specific Configuration

### Required Capabilities
- Background Modes: None (local notifications only)
- Push Notifications: Local only (no APNs required)

### Info.plist
Privacy descriptions are pre-configured for App Store compliance.

---

## Post-Build Steps

### Android (Google Play)
1. Download AAB from EAS dashboard
2. Create new release in Google Play Console
3. Upload AAB to Internal Testing track first
4. Test on multiple devices
5. Promote to Production when ready

### iOS (App Store)
1. Download IPA from EAS dashboard
2. Upload to App Store Connect via Transporter
3. Submit for TestFlight review
4. Test via TestFlight
5. Submit for App Store review

---

## Version Increment for Next Release

Update these values in `app.json`:
```json
{
  "version": "1.1.0",
  "ios": {
    "buildNumber": "2"
  },
  "android": {
    "versionCode": 2
  }
}
```

---

## Troubleshooting

### Build Fails on Notifications
Ensure `expo-notifications` plugin is in app.json:
```json
"plugins": [
  ["expo-notifications", { "sounds": [] }]
]
```

### APK Size Optimization
Enable ProGuard/R8 in EAS:
```json
"production": {
  "android": {
    "buildType": "app-bundle",
    "enableProguardInReleaseBuilds": true
  }
}
```

---

## Quick Reference

| Build Type | Command | Output |
|------------|---------|--------|
| Play Store | `eas build -p android --profile production` | `.aab` |
| Test APK | `eas build -p android --profile production-apk` | `.apk` |
| App Store | `eas build -p ios --profile production` | `.ipa` |
| Local Dev | `eas build -p android --profile development` | `.apk` (dev) |
