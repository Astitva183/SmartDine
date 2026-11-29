import React, { useState } from 'react';
import { Mic, Square, Loader2, Volume2, Send, Sparkles } from 'lucide-react';
import { MIC_STATUS_LABELS, getQuickSuggestions, getLanguageMeta } from '../utils/localize.js';

export default function MicHero({
  micState = 'idle', // 'idle' | 'listening' | 'processing' | 'speaking'
  activeLang = 'en',
  suggestionLanguage = null,
  interimTranscript = '',
  voiceNotice = '',
  sttModeLabel = '',
  disabled = false,
  onMicClick,
  onSubmitText,
}) {
  const [typedText, setTypedText] = useState('');
  const [tappedSuggestion, setTappedSuggestion] = useState(null);
  const labels = MIC_STATUS_LABELS[activeLang] || MIC_STATUS_LABELS.en;
  const statusText = labels[micState] || labels.idle;

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const clean = typedText.trim();
    if (!clean || disabled || micState === 'processing') return;
    setTypedText('');
    onSubmitText(clean, activeLang);
  };

  return (
    <div className="voice-panel rounded-3xl border border-[#D97706]/30 bg-[#1E1612] px-4 py-4 text-[#FAF5EE] shadow-xl">
      {/* Sample Quick Phrases */}
      <div className="mb-3">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
            <Sparkles className="h-3.5 w-3.5" />
            {suggestionLanguage && suggestionLanguage !== 'all' ? `Try asking in ${getLanguageMeta(suggestionLanguage).nativeName}` : 'Need inspiration? Try asking'}
          </span>
          {sttModeLabel && (
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#E7D8C9]">
              {sttModeLabel}
            </span>
          )}
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {getQuickSuggestions(suggestionLanguage).map((phrase) => (
            <button
              key={phrase.id}
              type="button"
              disabled={disabled || micState === 'processing'}
              onClick={() => { setTappedSuggestion(null); requestAnimationFrame(() => setTappedSuggestion(phrase.id)); onSubmitText(phrase.text, phrase.lang); }}
              onAnimationEnd={() => setTappedSuggestion(null)}
              className={`${tappedSuggestion === phrase.id ? 'suggestion-tap' : ''} inline-flex min-h-12 shrink-0 items-center gap-2 rounded-2xl border border-[#D97706]/30 bg-[#2A1F1A] px-3.5 py-2 text-left text-xs font-semibold text-[#FAF5EE] transition hover:border-[#F59E0B] hover:bg-[#3A2B24] disabled:opacity-50`}
            >
              <span className="rounded-md bg-[#D97706]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#FCD34D]">
                {phrase.badge}
              </span>
              <span className="max-w-[230px] truncate">{phrase.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Hero Mic Button & Status */}
      <div className="flex flex-col items-center py-2">
        <div className="relative flex items-center justify-center">
          {micState === 'listening' && (
            <>
              <span className="animate-mic-ring absolute h-20 w-20 rounded-full bg-[#C2410C]/45" />
              <span className="animate-mic-ring-delay absolute h-20 w-20 rounded-full bg-[#D97706]/35" />
            </>
          )}
          {micState === 'speaking' && (
            <span className="animate-mic-ring absolute h-20 w-20 rounded-full bg-[#D97706]/40" />
          )}

          <button
            type="button"
            disabled={disabled || micState === 'processing'}
            onClick={onMicClick}
            aria-label={statusText}
            className={`mic-hero-button ${micState === 'idle' ? 'mic-idle' : ''} relative z-10 flex h-20 w-20 items-center justify-center rounded-full border-2 shadow-lg transition active:scale-95 disabled:opacity-60 ${
              micState === 'listening'
                ? 'border-[#FCA5A5] bg-[#C2410C] text-white shadow-[#C2410C]/40'
                : micState === 'processing'
                  ? 'border-[#FCD34D]/60 bg-[#3B2C24] text-[#FCD34D]'
                  : micState === 'speaking'
                    ? 'border-[#FDE68A] bg-[#D97706] text-[#1E1612] shadow-[#D97706]/40'
                    : 'border-[#FBBF24] bg-gradient-to-br from-[#F59E0B] to-[#C2410C] text-[#1E1612] shadow-[#D97706]/30 hover:brightness-105'
            }`}
          >
            {micState === 'listening' && <Square className="h-7 w-7 fill-current" />}
            {micState === 'processing' && <Loader2 className="h-8 w-8 animate-spin" />}
            {micState === 'speaking' && <Volume2 className="h-8 w-8" />}
            {micState === 'idle' && <Mic className="h-8 w-8 stroke-[2.4]" />}
          </button>
        </div>

        <div className="mt-2.5 flex min-h-6 items-center gap-2 text-center" role="status" aria-live="polite">
          {(micState === 'listening' || micState === 'speaking') && (
            <span className="inline-flex h-4 items-center gap-1" aria-hidden="true">
              <span className="animate-voice-bar h-3.5 w-1 rounded-full bg-[#FBBF24]" />
              <span
                className="animate-voice-bar h-4 w-1 rounded-full bg-[#F59E0B]"
                style={{ animationDelay: '0.15s' }}
              />
              <span
                className="animate-voice-bar h-3 w-1 rounded-full bg-[#FB923C]"
                style={{ animationDelay: '0.3s' }}
              />
            </span>
          )}
          <span className="text-sm font-bold tracking-wide text-[#FAF5EE]">
            {statusText}
          </span>
        </div>

        {interimTranscript && (
          <p className="mt-1.5 max-w-md rounded-xl bg-white/10 px-3 py-1.5 text-center text-xs italic text-[#FDE68A]">
            “{interimTranscript}”
          </p>
        )}

        {voiceNotice && (
          <p className="mt-1.5 max-w-md rounded-xl border border-[#FBBF24]/30 bg-[#2E221C] px-3 py-1.5 text-center text-xs text-[#FDE68A]">
            {voiceNotice}
          </p>
        )}
      </div>

      {/* Type instead fallback input bar */}
      <form onSubmit={handleFormSubmit} className="mt-2 flex items-center gap-2">
        <input
          type="text"
          value={typedText}
          onChange={(e) => setTypedText(e.target.value)}
          disabled={disabled || micState === 'processing'}
          placeholder="Type instead in EN / हिं / ಕನ್ನಡ / தமிழ் / తెలుగు…"
          aria-label="Type your message to the restaurant assistant"
          className="min-h-12 flex-1 rounded-2xl border border-white/15 bg-[#2A1F1A] px-4 text-sm text-[#FAF5EE] placeholder:text-[#B8A596] focus:border-[#F59E0B] focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!typedText.trim() || disabled || micState === 'processing'}
          aria-label="Send message"
          className="inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 rounded-2xl bg-[#D97706] px-4 text-sm font-bold text-[#1E1612] transition hover:bg-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
