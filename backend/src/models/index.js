import mongoose from 'mongoose';
const {Schema, model} = mongoose;

const userSchema = new Schema({
  email: {type: String, required: true, unique: true, lowercase: true, trim: true},
  name: {type: String, required: true, maxlength: 60},
  chatTimes: {type:[Number], select:false, default:[]},
  passwordHash: {type: String, required: true, select: false},
  role: {type: String, enum: ['fan', 'admin'], default: 'fan'}
}, {timestamps: true, versionKey: false});

const browserSessionSchema = new Schema({
  _id: String,
  userId: {type: Schema.Types.ObjectId, ref: 'User', required: true},
  expiresAt: {type: Date, required: true, expires: 0}
}, {versionKey: false});
export const BrowserSession = model('BrowserSession', browserSessionSchema);

// One immutable scoring event per delivery. Restart recovery replays the latest round.
const ballSchema = new Schema({
  matchId: {type: String, required: true},
  seq: {type: Number, required: true, min: 1},
  roundId: Number, innings: Number, over: Number, ball: Number,
  batter: String, bowler: String, outcome: String,
  runs: Number, extras: Number, isLegal: Boolean, isWicket: Boolean,
  commentary: String, commentarySource: {type: String, enum: ['local','llm']},
  timestamp: Date
}, {versionKey: false});
ballSchema.index({matchId: 1, seq: 1}, {unique: true});
ballSchema.index({matchId: 1, roundId: 1, seq: 1});
export const User = model('User', userSchema);
export const Ball = model('Ball', ballSchema);

const predictionSchema = new Schema({
  matchId: {type:String,required:true},
  roundId: {type:Number,required:true},
  innings: {type:Number,enum:[1,2],required:true},
  over: {type:Number,min:1,required:true},
  userId: {type: Schema.Types.ObjectId, required:true, ref:'User'},
  name: {type:String,required:true},
  bucket: {type:String,enum:['0-5','6-10','11+'],required:true},
  status: {type:String,enum:['pending','scored','void'],default:'pending'},
  points: {type:Number,default:null},
  actualRuns: {type:Number,default:null}
}, {timestamps:true,versionKey:false});
predictionSchema.index({matchId:1,roundId:1,innings:1,over:1,userId:1},{unique:true});
predictionSchema.index({matchId:1,status:1,roundId:1});
predictionSchema.index({matchId:1,userId:1,_id:-1});
export const Prediction = model('Prediction', predictionSchema);

const chatSchema = new Schema({
  matchId:{type:String,required:true},
  userId:{type:Schema.Types.ObjectId,ref:'User',required:true},
  name:{type:String,required:true},
  text:{type:String,required:true,maxlength:280},
  createdAt:{type:Date,default: Date.now}
}, {versionKey:false});
chatSchema.index({matchId:1,_id:-1});
export const Chat = model('Chat',chatSchema);

const reviewSchema = new Schema({
  matchId: String, roundId: Number, innings: Number,
  highlights: [String], source: {type: String, enum: ['local','llm','llm-template']}
}, {versionKey:false});
reviewSchema.index({matchId:1,roundId:1,innings:1},{unique:true});
export const InningsReview = model('InningsReview',reviewSchema);

// One opt-in browser per account. No subscription details appear in public match APIs.
const alertSchema = new Schema({
  userId:{type:Schema.Types.ObjectId,ref:'User',required:true,unique:true},
  endpoint:{type:String,required:true,unique:true},
  keys:{auth:String,p256dh:String}
},{versionKey:false});
export const WicketAlert = model('WicketAlert',alertSchema);
