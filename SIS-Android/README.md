# Students Information Management System (SIS) - Android app

An **offline** Android version of the Students Information Management System for
Binyaminu Usman Polytechnic, Hadejia. It has the same design and functions as the
PHP/MySQL (XAMPP) version: administrator and staff roles, student registration,
academic (GPA/CGPA), clinic and library records, search, printable reports,
staff management, audit log, and backup/restore.

* Works with **no internet** and asks for **no permissions** (not even INTERNET).
* Records are stored on the phone itself.
* Android 7.0 (API 24) or newer.

| Home | Dashboard | Registration | Student profile | Staff menu | Report |
|---|---|---|---|---|---|
| ![](docs/01_home_setup.png) | ![](docs/02_admin_dashboard.png) | ![](docs/03_register_form.png) | ![](docs/04_profile.png) | ![](docs/05_staff_drawer.png) | ![](docs/06_report.png) |

## Get the APK from GitHub (no Android Studio needed)

1. Create a new repository on GitHub (for example `sis-android`).
2. Upload this whole project to it. With Git:
   ```bash
   git init
   git add .
   git commit -m "SIS Android app"
   git branch -M main
   git remote add origin https://github.com/<your-username>/sis-android.git
   git push -u origin main
   ```
   Make sure the hidden folder `.github/workflows/build-apk.yml` is uploaded. If you upload through
   the browser and the hidden folder is skipped, use **Add file > Create new file**, type the name
   `.github/workflows/build-apk.yml` and paste the contents of that file.
3. Open the **Actions** tab. The workflow **Build Android APK** starts by itself after the push
   (or click **Run workflow**).
4. When it turns green, open the run and download **SIS-APK** from the *Artifacts* section.
   Unzip it to get `SIS-BUPH-Hadejia.apk`.
5. To get a download link under **Releases**, push a version tag:
   ```bash
   git tag v1.0
   git push origin v1.0
   ```

## Install on the phone

1. Copy `SIS-BUPH-Hadejia.apk` to the phone and open it.
2. If Android asks, allow installing apps from this source (Settings > Install unknown apps).
3. Open **SIS Hadejia**.

## First use

1. Tap **First-Time Setup** and create the administrator account.
2. Staff members tap **Staff Sign Up** to create their own accounts. The administrator can suspend or
   activate staff accounts.
3. Register students, then open a student to add results, clinic visits and library loans.

## Important: back up your data

Records live inside the app. **Uninstalling the app or clearing its storage deletes them.**
Log in as administrator and use **Backup & Restore > Create Backup File** regularly.
The backup is saved in `Android/data/ng.edu.buph.sis/files/Documents/` on the phone; copy it to a
memory card or another device. **Restore** loads a backup file back into the app.

The **Print** buttons open the Android print dialog, where you can choose **Save as PDF**.

## Run it in a computer browser (for testing)

```bash
cd app/src/main/assets/www
python3 -m http.server 8000
```
Open `http://localhost:8000` in a browser.

## Build on your own computer (optional)

Install JDK 17 and the Android SDK (platform 34), then run `gradle assembleDebug`
(Gradle 8.5). The APK is created at `app/build/outputs/apk/debug/app-debug.apk`.

## Notes

* The APK built by the workflow is a **debug-signed** APK. It installs and runs normally.
  Publishing on Google Play needs a release keystore.
* Passwords are stored as salted PBKDF2 hashes. The data are not encrypted on the device, so protect
  the phone with a screen lock.
* All data are kept in the app's local storage, which suits a few thousand student records.

## Project layout

```
app/src/main/assets/www/   the app (index.html, css/style.css, js/db.js, js/app.js)
app/src/main/java/...      MainActivity.java (WebView host, backup saving, printing)
.github/workflows/         build-apk.yml (builds the APK on GitHub)
```
