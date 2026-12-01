# Sound Pad Studio Android APK

This project includes a GitHub Actions workflow to build a debug APK in the cloud.

1. Upload the project files to a GitHub repository on the `main` branch.
2. Open the repository's **Actions** tab.
3. Select **Build Sound Pad Studio APK**.
4. Tap **Run workflow**.
5. When it finishes successfully, open the run and download the **Sound-Pad-Studio-APK** artifact.
6. Extract the downloaded artifact ZIP. It contains `app-debug.apk`.
7. Tap the APK to install on Android. If Android asks for permission to install from that source, follow the system prompt for the file manager/browser you used.

This is a debug APK for personal testing, not a Play Store release.
