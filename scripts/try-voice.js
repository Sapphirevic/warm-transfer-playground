'use strict';

// Usage: node scripts/try-voice.js +233XXXXXXXXX [voice] [language]
// Rings the number and speaks a sample technician brief in the chosen Twilio voice, so you
// can hear a voice before using it on a real call. Defaults to TWILIO_SAY_VOICE from .env.
// Examples:
//   node scripts/try-voice.js +233240469445
//   node scripts/try-voice.js +233240469445 Polly.Amy-Generative en-GB
//   node scripts/try-voice.js +233240469445 Google.en-US-Chirp3-HD-Aoede en-US
//   node scripts/try-voice.js +233240469445 default
const { envPath } = require('./env-file');

require('dotenv').config({ path: envPath, quiet: true });

const twilio = require('twilio');

const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER } = process.env;
const [to, voiceArg, languageArg] = process.argv.slice(2);
if (!to || !/^\+[1-9]\d{6,14}$/.test(to)) {
  console.error('Usage: node scripts/try-voice.js +233XXXXXXXXX [voice] [language]');
  process.exit(1);
}
if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
  console.error('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER must be set in .env.');
  process.exit(1);
}

const voice = (voiceArg || process.env.TWILIO_SAY_VOICE || 'Polly.Joanna-Generative').trim();
const language = (languageArg || process.env.TWILIO_SAY_LANGUAGE || 'en-US').trim();
const builtIn = ['default', 'off', 'none'].includes(voice.toLowerCase());

const vr = new twilio.twiml.VoiceResponse();
const say = (text) => (builtIn ? vr.say(text) : vr.say({ voice, language }, text));
say('Caller reports a broken door handle in their apartment and needs a technician. Progress so far: the door still opens, but the handle is loose.');
say('Press 1 to connect to the resident.');
vr.pause({ length: 1 });
say('One moment please. A technician has joined the call.');

twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN).calls
  .create({ to, from: TWILIO_PHONE_NUMBER, twiml: vr.toString() })
  .then((call) => console.log(`Calling ${to} with ${builtIn ? "Twilio's built-in voice" : `${voice} (${language})`}: ${call.sid}`))
  .catch((err) => {
    console.error(`Twilio rejected the call: ${err.code ? `error ${err.code}: ` : ''}${err.message}`);
    process.exit(1);
  });
