# ZeroConnection mobile app (Android and iPhone)

One React Native (Expo) app, same design and same API as the web app.

## Run it on your phone (easiest)
1. Start the server on your computer: `bash start.command` (from the project folder).
2. In a second Terminal window: `cd apps/mobile && npx expo start`
3. Install **Expo Go** on your Android phone, make sure the phone is on the same Wi-Fi, and scan the QR code.
   The app finds your computer's address by itself. Login codes (OTP) show in the server window.

## Run it in the Android emulator (Android Studio)
1. Open Android Studio, then Device Manager, then start a virtual phone.
2. `cd apps/mobile && npx expo start --android` (the emulator reaches the server at 10.0.2.2:4000).

## Other
- `npm run mobile:typecheck`, `npm run mobile:test`
- Pointing at another server: `EXPO_PUBLIC_API_URL=https://api.example.com npx expo start`
- Online payment (Razorpay) and Google sign-in need a native build; until then the app uses the server's test payment.

## Speed
Development mode is slow on an emulator (it checks everything and recompiles). To feel the real speed, run:

    npx expo start --no-dev --minify

then press `a`. For the closest thing to the store app, build a release version once (10 to 20 minutes the first time):

    npx expo run:android --variant release
