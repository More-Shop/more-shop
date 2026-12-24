import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { installGlobalErrorReporting } from './lib/errorlog';
import { loadPlatformAppearance } from './lib/theme';
import { supabase } from './lib/supabase';
import { installNative } from './lib/native';

installGlobalErrorReporting();
installNative();
void loadPlatformAppearance(async () => (await supabase.rpc('public_appearance')).data);

// LINE LIFF endpoint URL is "<site>/?liff=<store-slug>" (hash fragments are
// not allowed there), so translate it into the hash route of the LIFF page.
const params = new URLSearchParams(window.location.search);
const liffSlug = params.get('liff');
if (liffSlug && !window.location.hash.startsWith('#/s/')) {
  window.location.hash = `#/s/${encodeURIComponent(liffSlug)}/line`;
}

// More Shop LINE login (platform LIFF endpoint "<site>/?app=line").
if (params.get('app') === 'line' && !window.location.hash.startsWith('#/line-login')) {
  window.location.hash = '#/line-login';
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
