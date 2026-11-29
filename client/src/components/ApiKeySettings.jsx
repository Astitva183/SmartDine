import React, { useState } from 'react';

export default function ApiKeySettings({ onKeysChanged }) {
  const [geminiKey, setGeminiKey] = useState('');
  const [sarvamKey, setSarvamKey] = useState('');
  const [keyMessage, setKeyMessage] = useState('');
  const canUseKeys = window.isSecureContext || ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

  const saveKeys = async (event) => {
    event.preventDefault();
    const keys = [geminiKey.trim(), sarvamKey.trim()];
    if (keys.some((key) => key && (!/^[\x21-\x7e]+$/.test(key) || key.length > 512))) {
      setKeyMessage('Keys must contain only printable characters without spaces.');
      return;
    }
    try {
      if (keys[0]) sessionStorage.setItem('smartdine_gemini_key', keys[0]);
      if (keys[1]) sessionStorage.setItem('smartdine_sarvam_key', keys[1]);
      setGeminiKey(''); setSarvamKey('');
      await onKeysChanged();
      setKeyMessage('Saved for this browser tab. The keys will be removed when the tab closes.');
    } catch { setKeyMessage('Could not save the keys in this browser.'); }
  };

  const clearKeys = async () => {
    sessionStorage.removeItem('smartdine_gemini_key');
    sessionStorage.removeItem('smartdine_sarvam_key');
    setGeminiKey(''); setSarvamKey('');
    try { await onKeysChanged(); } catch { /* The app can still run offline. */ }
    setKeyMessage('Browser keys removed. Server-configured keys may still be active.');
  };

  return (
          <details className="rounded-2xl border border-[#D97706]/30 bg-[#FAF5EE] p-4">
            <summary className="cursor-pointer font-bold text-[#1E1612]">Optional: add API keys</summary>
            <p className="mt-2 text-sm leading-relaxed text-[#59483a]">Add Gemini or Sarvam keys for cloud AI and voice. They stay in this browser tab until it closes. Server-configured keys remain available.</p>
            {!canUseKeys && <p className="mt-2 text-sm font-bold text-[#B91C1C]">Use HTTPS or localhost to enter keys securely.</p>}
            <form onSubmit={saveKeys} className="mt-3 grid gap-3">
              <label className="grid gap-1 text-sm font-bold">Gemini API key<input type="password" autoComplete="off" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} disabled={!canUseKeys} placeholder="Enter a Gemini key" className="min-h-12 rounded-xl border border-[#1E1612]/20 bg-white px-3 font-normal" /></label>
              <label className="grid gap-1 text-sm font-bold">Sarvam API key<input type="password" autoComplete="off" value={sarvamKey} onChange={(e) => setSarvamKey(e.target.value)} disabled={!canUseKeys} placeholder="Enter a Sarvam key" className="min-h-12 rounded-xl border border-[#1E1612]/20 bg-white px-3 font-normal" /></label>
              <p className="text-xs text-[#6B574B]">Leave a field empty to keep its existing browser key. Keys are not verified until used.</p>
              <div className="flex flex-wrap gap-2"><button type="submit" disabled={!canUseKeys || (!geminiKey.trim() && !sarvamKey.trim())} className="min-h-12 rounded-xl bg-[#1E1612] px-4 text-sm font-bold text-white disabled:opacity-50">Save keys</button><button type="button" onClick={clearKeys} className="min-h-12 rounded-xl border border-[#1E1612]/20 px-4 text-sm font-bold">Remove browser keys</button></div>
              {keyMessage && <p role="status" className="text-sm text-[#59483a]">{keyMessage}</p>}
            </form>
          </details>
  );
}
