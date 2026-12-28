import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

let supabase = null;
let isConfigured = false;

// A password-recovery email link can redirect back to any page (the
// Supabase project's configured Site URL, not necessarily
// /reset-password -- see App.jsx), and supabase-js consumes and
// strips the token hash from the URL as soon as this client is
// created, which can happen before any component has mounted to
// notice. Registering this listener right here, at module load, is
// the earliest possible point -- so it can't miss the event no
// matter which page happens to be rendering when the link is opened.
let recoveryDetected = false;
let recoveryListeners = [];

function notifyRecoverySession() {
  recoveryDetected = true;
  const listeners = recoveryListeners;
  recoveryListeners = [];
  listeners.forEach((callback) => callback());
}

if (url && anonKey) {
  try {
    supabase = createClient(url, anonKey);
    isConfigured = true;
    supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        notifyRecoverySession();
      }
    });
  } catch (e) {
    console.warn('Supabase client init failed', e);
  }
}

export function isRecoverySession() {
  return recoveryDetected;
}

// PASSWORD_RECOVERY fires asynchronously (supabase-js has to process
// the URL token before it knows), so a one-time mount check can race
// it and miss the event entirely. This calls back immediately if the
// event already happened, or later, whichever comes first -- callers
// don't have to guess which case they're in.
export function onRecoverySession(callback) {
  if (recoveryDetected) {
    callback();
    return () => {};
  }
  recoveryListeners.push(callback);
  return () => {
    recoveryListeners = recoveryListeners.filter((cb) => cb !== callback);
  };
}

// Only used for Supabase Auth (the password-reset email flow). All data
// reads and writes go through the API; the public anon key has no table
// access (see supabase/migrations/20261228000000_security_rls_lockdown.sql).
export { isConfigured, supabase };
