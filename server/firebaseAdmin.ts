import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const isConfigured =
  Boolean(firebaseConfig?.projectId) &&
  firebaseConfig.projectId !== 'remixed-project-id';

let adminAuthInstance: ReturnType<typeof getAuth> | null = null;

if (isConfigured) {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });
  adminAuthInstance = getAuth(adminApp);
}

export interface VerifiedIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export type TokenVerifier = (token: string) => Promise<VerifiedIdentity | null>;

/**
 * Verifies a Firebase ID token against Google's public certificates (requires zero IAM).
 */
export async function verifyFirebaseToken(token: string): Promise<VerifiedIdentity | null> {
  if (!adminAuthInstance || !token || token.length > 8192) return null;
  try {
    const decoded = await adminAuthInstance.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email ?? '',
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : '',
    };
  } catch (err) {
    console.warn(
      '[firebaseAdmin] verifyIdToken failed:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}
