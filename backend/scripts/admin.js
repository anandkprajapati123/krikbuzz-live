import dotenv from 'dotenv';
import {connectDatabase} from '../src/database.js';
import {User} from '../src/models/index.js';
dotenv.config({quiet: true});
const email = process.argv[2]?.toLowerCase().trim();
if (!email) throw new Error('Usage: npm run admin -- your-registered-email');
const close = await connectDatabase({uri: process.env.MONGODB_URI});
try {
  const result = await User.updateOne({email}, {$set: {role: 'admin'}});
  if (!result.matchedCount) throw new Error('Create that account first.');
  console.log('Role updated. Restart the server and sign in again.');
} finally {
  await close();
}
