# CII&E Monitoring with a login for each person

- **Incubation Manager:** gives daily tasks, sees every report, manages all records and creates staff logins.
- **Staff:** log in with their own email and password, see only their own tasks, and report each one as Finished or Not finished.

## Step 1. Put the project on GitHub
1. At github.com, create a new **Private** repository.
2. Unzip this project. Choose **Add file > Upload files** and drag in everything inside the `ciie-monitoring` folder, including `src`.
3. Do not upload the backup file. It holds staff records.

## Step 2. Open it in Google AI Studio
1. Go to aistudio.google.com and open **Build**.
2. Press **+** in the prompt box, choose **Import from GitHub** and pick the repository.
3. Paste this prompt. When the Firebase card appears, press **Enable Firebase**.

> This is a finished app built with Vite and plain JavaScript. Run it as it is. Do not convert it to React, change the design or features, or add AI features.
>
> Connect Firebase: Firestore for storage, and Firebase Authentication with the **Email/Password** method. Do not add Google sign-in.
> - `src/store.js` and `src/login.js` already have all the database and login code. Use them. Do not write a second version.
> - Put the connection details in `firebase-applet-config.json` in the project root: `apiKey`, `authDomain`, `projectId`, `appId` and `firestoreDatabaseId`.
> - Deploy the existing `firestore.rules` exactly as written. Do not loosen or rewrite them.
> - Tell me which Firebase project and which Firestore database you used.

## Step 3. Create the manager's login (once only)
Do this in the Firebase console (console.firebase.google.com), in the project named by AI Studio.
1. **Authentication > Sign-in method:** check that **Email/Password** is enabled.
2. **Authentication > Users > Add user:** enter the manager's email and a strong password. Copy the **User UID** shown in the list.
3. **Firestore Database**, in the database AI Studio named: **Start collection**, with the collection ID `members`. For the document ID, paste the User UID. Add these fields:

| Field | Type | Value |
| --- | --- | --- |
| `email` | string | the manager's email |
| `staff` | string | `vijayakumar` |
| `role` | string | `manager` |
| `active` | boolean | `true` |
| `temp` | boolean | `false` |

## Step 4. Bring in the records
Log in to the app as the manager. On **Home > Backup**, press **Restore backup** and choose `CIIE Monitoring backup 2026-12-30.json`.

## Step 5. Create a login for each staff member
1. Open **Staff** and press **Create login** on the person's card.
2. Enter their email. The app suggests a temporary password.
3. Press **Copy** and give the details to that person privately. They must choose their own password at first login.

**Manage** on the same card sends a password reset email or turns the login off.

## Step 6. Check before real use
- [ ] Log in as one staff member. Only that person's tasks are shown.
- [ ] Report a task as Finished, log out, log in as the manager and see the report.
- [ ] In the Firebase console, open **Firestore > Rules** and check that they match `firestore.rules`.
- [ ] Turn one login off and check that the person can no longer enter.

## Step 7. Publish
Use **Share > Publish** in AI Studio, and give staff that address. Publishing uses Google Cloud Run and may cost money, so read the billing notice first.

## Files
| File | What it is |
| --- | --- |
| `src/main.js` | Screens and actions |
| `src/login.js` | Login, change password and staff logins |
| `src/store.js` | Database and accounts |
| `src/style.css` | Design for phone and desktop |
| `firestore.rules` | Who may read and change what |
| `firebase-applet-config.json` | Firebase connection details |

Until Firebase is connected, the app runs in trial mode: no logins, and records stay in that browser only.
