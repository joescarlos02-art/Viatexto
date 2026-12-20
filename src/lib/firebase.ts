import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  inMemoryPersistence,
  GoogleAuthProvider,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const DRIVE_OAUTH_APP_NAME = 'via-texto-drive-oauth';

const existingDefaultApp = getApps().find((a) => a.name === '[DEFAULT]');
const app = existingDefaultApp ?? initializeApp(firebaseConfig);

export const auth = existingDefaultApp
  ? getAuth(app)
  : initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });

// Isolated in-memory Auth instance dedicated strictly to Google Drive OAuth popups.
// Allows choosing or switching any Google account for Drive without affecting the primary Via_texto login.
const existingDriveApp = getApps().find((a) => a.name === DRIVE_OAUTH_APP_NAME);
const driveApp = existingDriveApp ?? initializeApp(firebaseConfig, DRIVE_OAUTH_APP_NAME);

export const driveAuth = existingDriveApp
  ? getAuth(driveApp)
  : initializeAuth(driveApp, {
      persistence: inMemoryPersistence,
    });

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
