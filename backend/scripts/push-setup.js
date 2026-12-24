import { appendFileSync, readFileSync } from 'node:fs';
import dotenv from 'dotenv';
import webpush from 'web-push';

const contact = process.argv[2] ?? '';
if (!/^mailto:[^\s@?#<>"']+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(contact)) {
  console.error(
    'Use npm run push:setup -- mailto:your-contact@example.com with a real contact email.'
  );
  process.exitCode = 1;
} else {
  let text;
  try {
    text = readFileSync('.env', 'utf8');
  } catch {
    console.error('First run npm run setup.');
    process.exit(1);
  }
  const env = dotenv.parse(text);
  if (['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'].some((k) => env[k]?.trim())) {
    console.error('Existing VAPID settings kept. Check the three values in your private .env.');
    process.exitCode = 1;
  } else {
    const keys = webpush.generateVAPIDKeys();
    appendFileSync(
      '.env',
      '\nVAPID_SUBJECT=' +
        contact +
        '\nVAPID_PUBLIC_KEY=' +
        keys.publicKey +
        '\nVAPID_PRIVATE_KEY=' +
        keys.privateKey +
        '\n'
    );
    console.log(
      'Saved VAPID settings in .env. Restart the server. Keep the private key out of Git.'
    );
  }
}
