'use strict';

const path = require('path');

const PROJECT_ROOT = path.join(__dirname, '..');
const E164_RE = /^\+[1-9]\d{6,14}$/;

const REQUIRED = [
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_PHONE_NUMBER',
  'ELEVENLABS_API_KEY',
  'ELEVENLABS_AGENT_ID',
  'TECH_NUMBERS',
  'PUBLIC_BASE_URL',
  'TOOL_SECRET',
  'TWILIO_AGENT_APP_SID',
];

function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((key) => !(env[key] || '').trim());
  if (missing.length) {
    const hint = missing.length === 1 && missing[0] === 'TWILIO_AGENT_APP_SID'
      ? 'run "node scripts/setup-agent-app.js" to create the TwiML App and fill it in'
      : 'copy .env.example to .env and fill it in';
    throw new Error(`Missing required env vars: ${missing.join(', ')} (${hint})`);
  }

  const agentAppSid = env.TWILIO_AGENT_APP_SID.trim();
  if (!/^AP[0-9a-f]{32}$/i.test(agentAppSid)) {
    throw new Error('TWILIO_AGENT_APP_SID must be a TwiML App SID (AP followed by 32 hex characters)');
  }

  const techNumbers = env.TECH_NUMBERS.split(',').map((n) => n.trim()).filter(Boolean);
  const badNumbers = [...techNumbers, env.TWILIO_PHONE_NUMBER.trim()].filter((n) => !E164_RE.test(n));
  if (badNumbers.length) {
    throw new Error(`These numbers are not E.164 (e.g. +15551234567): ${badNumbers.join(', ')}`);
  }

  // Technicians are always called one at a time on this branch. DIAL_MODE is no longer
  // read; a leftover "parallel" only produces a startup warning so nobody thinks it applies.
  const warnings = [];
  const dialModeSetting = (env.DIAL_MODE || '').trim().toLowerCase();
  if (dialModeSetting && dialModeSetting !== 'sequential') {
    warnings.push(`DIAL_MODE=${env.DIAL_MODE.trim()} is ignored: technicians are always called one at a time on this branch. Set DIAL_MODE=sequential (valid on every branch) to silence this.`);
  }

  // Branch "iris-troubleshoots-while-searching": no hold music by default. Iris stays with
  // the resident and helps them troubleshoot while technicians are called. Set a number of
  // seconds (e.g. HOLD_MUSIC_DELAY_SEC=5) to bring the music back.
  const holdSetting = (env.HOLD_MUSIC_DELAY_SEC || 'off').trim().toLowerCase();
  const holdDelayMs = holdSetting === 'off' ? null : Number(holdSetting) * 1000;
  if (holdDelayMs !== null && !(holdDelayMs >= 0)) {
    throw new Error(`HOLD_MUSIC_DELAY_SEC must be a number of seconds or "off", got "${env.HOLD_MUSIC_DELAY_SEC}"`);
  }

  const resumeSetting = (env.HOLD_MUSIC_RESUME_SEC || '13').trim();
  const holdResumeMs = Number(resumeSetting) * 1000;
  if (!(holdResumeMs >= 0)) {
    throw new Error(`HOLD_MUSIC_RESUME_SEC must be a number of seconds, got "${env.HOLD_MUSIC_RESUME_SEC}"`);
  }

  // On/off switches for the Twilio recordings and live transcripts (all on unless set to false).
  const flag = (name) => {
    const value = (env[name] || '').trim().toLowerCase();
    if (!value) return true;
    if (['true', '1', 'on', 'yes'].includes(value)) return true;
    if (['false', '0', 'off', 'no'].includes(value)) return false;
    throw new Error(`${name} must be true or false, got "${env[name]}"`);
  };

  // The voice Twilio speaks the technician brief, "Press 1", "One moment please" and the room
  // announcement in (D38). "default" keeps Twilio's built-in voice.
  const voiceSetting = (env.TWILIO_SAY_VOICE || 'Polly.Joanna-Generative').trim();
  const sayVoice = ['default', 'off', 'none'].includes(voiceSetting.toLowerCase()) ? '' : voiceSetting;
  if (sayVoice && !/^[A-Za-z][A-Za-z0-9._-]*$/.test(sayVoice)) {
    throw new Error(`TWILIO_SAY_VOICE must be a Twilio voice name such as Polly.Joanna-Generative or Google.en-US-Chirp3-HD-Aoede, or "default", got "${voiceSetting}"`);
  }
  const sayLanguage = (env.TWILIO_SAY_LANGUAGE || 'en-US').trim();
  if (!/^[a-z]{2,3}-[A-Za-z]{2,4}$/.test(sayLanguage)) {
    throw new Error(`TWILIO_SAY_LANGUAGE must be a language code such as en-US or en-GB, got "${env.TWILIO_SAY_LANGUAGE}"`);
  }

  const publicBaseUrl = env.PUBLIC_BASE_URL.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(publicBaseUrl)) {
    throw new Error('PUBLIC_BASE_URL must start with https:// (your ngrok URL, no trailing path)');
  }

  return {
    port: Number(env.PORT) || 3000,
    publicBaseUrl,
    twilioAccountSid: env.TWILIO_ACCOUNT_SID.trim(),
    twilioAuthToken: env.TWILIO_AUTH_TOKEN.trim(),
    twilioPhoneNumber: env.TWILIO_PHONE_NUMBER.trim(),
    elevenLabsApiKey: env.ELEVENLABS_API_KEY.trim(),
    elevenLabsAgentId: env.ELEVENLABS_AGENT_ID.trim(),
    // Optional: the agent branch to run (ElevenLabs agent versioning, "agtbrch_…").
    // Empty = the agent's main branch.
    elevenLabsBranchId: (env.ELEVENLABS_BRANCH_ID || '').trim() || null,
    elevenLabsApiBase: (env.ELEVENLABS_API_BASE || 'https://api.elevenlabs.io').trim().replace(/\/+$/, ''),
    toolSecret: env.TOOL_SECRET.trim(),
    // Called in this order, one at a time.
    techNumbers,
    warnings,
    ringTimeoutSec: Number(env.RING_TIMEOUT_SEC) || 20,
    // TwiML App whose Voice URL is PUBLIC_BASE_URL/twilio/agent-leg. Iris joins the call through it.
    agentAppSid,
    // Hold music for the resident while technicians are called. It starts this long after
    // the tool call, so Iris can finish saying "please hold". null = no hold music.
    holdDelayMs,
    // When a technician does not take the call, the resident comes off hold so Iris can tell
    // them. This is how long after that the music starts again (and Iris is muted again).
    holdResumeMs,
    // Cues to Iris wait for nobody to be talking for this long (D23)...
    cueQuietGapMs: Number(env.CUE_QUIET_GAP_MS) >= 0 && env.CUE_QUIET_GAP_MS !== undefined && env.CUE_QUIET_GAP_MS !== '' ? Number(env.CUE_QUIET_GAP_MS) : 700,
    // ...but never longer than this before they are sent anyway.
    cueMaxWaitMs: Number(env.CUE_MAX_WAIT_MS) > 0 ? Number(env.CUE_MAX_WAIT_MS) : 20000,
    // When a technician joins, they wait on hold until Iris has finished talking (D30). This is
    // only a safety net in case Twilio never reports that she stopped.
    handoverMaxWaitMs: Number(env.HANDOVER_MAX_WAIT_MS) > 0 ? Number(env.HANDOVER_MAX_WAIT_MS) : 60000,
    // If Iris makes no update_transfer call after the technician pressed 1, she is sent a short
    // "Wrap up now." cue (at a pause) so she tells the caller herself (D39). false = go straight
    // to the room announcement instead.
    handoverWrapUpCue: flag('HANDOVER_WRAPUP_CUE'),
    // How long the cue takes to play, during which her speech is not counted as her handover.
    handoverCueAllowanceMs: Number(env.HANDOVER_CUE_ALLOWANCE_MS) >= 0 && env.HANDOVER_CUE_ALLOWANCE_MS !== undefined && env.HANDOVER_CUE_ALLOWANCE_MS !== '' ? Number(env.HANDOVER_CUE_ALLOWANCE_MS) : 2500,
    // After Iris is cued to introduce the technician (D32), how long to wait for her to start
    // before handing over anyway (counted from when Twilio has finished saying the cue).
    handoverWrapUpWaitMs: Number(env.HANDOVER_WRAPUP_WAIT_MS) > 0 ? Number(env.HANDOVER_WRAPUP_WAIT_MS) : 6000,
    // Once the technician is in, Iris is asked to hand over in her next update_transfer reply
    // (D33). If she makes no such call within this long, the server hands over without her.
    handoverReplyWaitMs: Number(env.HANDOVER_REPLY_WAIT_MS) > 0 ? Number(env.HANDOVER_REPLY_WAIT_MS) : 10000,
    // If Iris is quiet when the technician joins, wait this long first in case she is just
    // starting a sentence Twilio has not reported yet (D27).
    handoverGraceMs: Number(env.HANDOVER_GRACE_MS) >= 0 && env.HANDOVER_GRACE_MS !== undefined && env.HANDOVER_GRACE_MS !== '' ? Number(env.HANDOVER_GRACE_MS) : 1500,
    // Technician updates reach Iris in her next update_transfer reply; if she makes no such
    // call within this long, the audio cue is used instead (D26).
    updateFallbackMs: Number(env.UPDATE_FALLBACK_MS) >= 0 && env.UPDATE_FALLBACK_MS !== undefined && env.UPDATE_FALLBACK_MS !== '' ? Number(env.UPDATE_FALLBACK_MS) : 8000,
    holdMusicUrl: (env.HOLD_MUSIC_URL || 'http://twimlets.com/holdmusic?Bucket=com.twilio.music.classical').trim(),
    // Voice and language for every <Say> (D38). Empty voice = Twilio's built-in voice.
    sayVoice,
    sayLanguage,
    // Separate dual-channel recordings of the resident's own line and each technician's line,
    // next to the room recording (which is always made).
    recordLegs: flag('RECORD_LEGS'),
    // Twilio Real-Time Transcription (both tracks) on the resident's line and each technician's line.
    liveTranscription: flag('LIVE_TRANSCRIPTION'),
    // The same on Iris's leg, which hears the whole room. Only used when LIVE_TRANSCRIPTION is on.
    liveTranscriptionIrisLeg: flag('LIVE_TRANSCRIPTION_IRIS_LEG'),
    // After a call ends, when to ask ElevenLabs for the transcript (it takes a moment to be ready).
    transcriptRetryMs: [5_000, 20_000, 60_000],
    // Transfer reports (one JSON file per resident call) and optional audio such as connecting.mp3.
    reportsDir: path.join(PROJECT_ROOT, 'reports'),
    publicDir: path.join(PROJECT_ROOT, 'public'),
  };
}

module.exports = { loadConfig, E164_RE };
