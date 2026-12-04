// Optional cloud copies in Supabase. Off by default. Needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
// at build time and the table/policies in supabase.sql. Audio is never uploaded, only the analysis.
const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const cloudConfigured = !!(URL_ && KEY);

let clientP = null;
async function client() {
  if (!cloudConfigured) throw new Error('Cloud sync is not configured in this build.');
  if (!clientP) clientP = import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_, KEY));
  return clientP;
}

export async function currentUser() {
  if (!cloudConfigured) return null;
  const sb = await client();
  const { data } = await sb.auth.getUser();
  return data?.user || null;
}

export async function sendMagicLink(email) {
  const sb = await client();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/about` } });
  if (error) throw error;
}

export async function signOut() { const sb = await client(); await sb.auth.signOut(); }

export async function uploadListening(rec, analysis, paintingBlob) {
  const sb = await client();
  const user = await currentUser();
  if (!user) throw new Error('Not signed in.');
  const path = `${user.id}/${rec.id}.png`;
  if (paintingBlob) await sb.storage.from('paintings').upload(path, paintingBlob, { upsert: true, contentType: 'image/png' });
  const { error } = await sb.from('listenings').upsert({
    id: rec.id,
    user_id: user.id,
    name: rec.name,
    recorded_at: rec.recordedAt,
    duration: rec.duration,
    environment: rec.environmentType,
    detections: analysis.events,
    indices: analysis.indices,
    report: analysis.report,
    painting_path: paintingBlob ? path : null,
    deleted_at: null,
  });
  if (error) throw error;
}

// When sync is switched off, existing cloud copies are marked for deletion.
export async function markAllForDeletion() {
  const sb = await client();
  const user = await currentUser();
  if (!user) return 0;
  const { data, error } = await sb.from('listenings').update({ deleted_at: new Date().toISOString() })
    .eq('user_id', user.id).is('deleted_at', null).select('id');
  if (error) throw error;
  return data?.length || 0;
}
