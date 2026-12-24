import dotenv from 'dotenv';
dotenv.config({ quiet: true });

export function testOrigin(input = process.argv[2]) {
  const u = new URL(input || 'http://127.0.0.1:' + (process.env.PORT || 5000));
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (
    (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) ||
    u.pathname !== '/' ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw new Error(
      'Use your own HTTPS origin or local HTTP server, without paths or credentials.'
    );
  return u.origin;
}
