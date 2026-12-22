import mongoose from 'mongoose';
const {Schema, model} = mongoose;

const userSchema = new Schema({
  email: {type: String, required: true, unique: true, lowercase: true, trim: true},
  name: {type: String, required: true, maxlength: 60},
  passwordHash: {type: String, required: true, select: false},
  role: {type: String, enum: ['fan', 'admin'], default: 'fan'}
}, {timestamps: true, versionKey: false});

// One immutable scoring event per delivery. Restart recovery replays the latest round.
const ballSchema = new Schema({
  matchId: {type: String, required: true},
  seq: {type: Number, required: true, min: 1},
  roundId: Number, innings: Number, over: Number, ball: Number,
  batter: String, bowler: String, outcome: String,
  runs: Number, extras: Number, isLegal: Boolean, isWicket: Boolean,
  timestamp: Date
}, {versionKey: false});
ballSchema.index({matchId: 1, seq: 1}, {unique: true});
ballSchema.index({matchId: 1, roundId: 1, seq: 1});
export const User = model('User', userSchema);
export const Ball = model('Ball', ballSchema);
